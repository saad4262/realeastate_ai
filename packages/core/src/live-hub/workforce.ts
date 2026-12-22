import type { Db, DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { listSkillSwitches, setSkillSwitch, skillIsUsable, SkillSwitchError } from '../skill-switches/switches';
import { HUB_AGENTS, hubAgent, isHubAgentKey, type HubAgentKey } from './agents';
import { HubError } from './approvals';
import { hubEvents, type HubEvent, type HubEventState } from './events';

/**
 * LIVE HUB → Your AI Workforce (ADR 0130): what each of the six agents did today, is doing, waits on and has still to
 * do — counted from the rows the platform's automatic work already writes. One statement for the work, one for the
 * switches. Who sees whose work is the Control Centre's rule (ADR 0091): your own, or the agency's for owners and admins.
 */

export type HubAgentStatus = 'working' | 'sleeping' | 'awaiting' | 'paused';

export type HubAgentView = {
  key: HubAgentKey;
  name: string;
  icon: string;
  status: HubAgentStatus;
  /** What it is on now, or will do next, or did last; its job when it has nothing today. */
  task: string;
  job: string;
  completed: number;
  /** Running, waiting for approval and still to come today. */
  remaining: number;
  waiting: number;
  failed: number;
  /** 0–100; 100 when everything today is done, 0 with nothing today. */
  progress: number;
  lastAt: Date | null;
  nextAt: Date | null;
  /** Newest first, at most three, today. */
  history: { at: Date; what: string }[];
  /** Everything it has today, oldest first, at most 40: the stream and the Scheduled list. */
  today: { key: string; at: Date; what: string; note: string | null; state: HubEventState }[];
  /** The newest failure today, in the words its source wrote. */
  error: string | null;
  /** Switches: how many of its skills are on, of how many. */
  skillsOn: number;
  skillsTotal: number;
};

export type HubWorkforce = { agents: HubAgentView[]; timeZone: string; mayPause: boolean };

/** Within this of now, an agent that did something counts as working. */
export const WORKING_WINDOW_MS = 15 * 60_000;

/**
 * The six cards from today's events and the switches. Pure, so the status rule is tested without a database.
 */
export function buildWorkforce(events: readonly HubEvent[], usable: ReadonlyMap<HubAgentKey, { on: number; total: number }>, now: Date): HubAgentView[] {
  return HUB_AGENTS.map((def) => {
    const mine = events.filter((e) => e.agent === def.key);
    const count = (s: HubEventState) => mine.filter((e) => e.state === s).length;
    const completed = count('done');
    const failed = count('bad');
    const waiting = count('wait');
    const running = count('running');
    const todo = count('todo');
    const remaining = waiting + running + todo;
    const past = mine.filter((e) => e.state === 'done' || e.state === 'bad').sort((a, b) => b.at.getTime() - a.at.getTime());
    const upcoming = mine.filter((e) => e.state === 'todo' && e.at.getTime() >= now.getTime()).sort((a, b) => a.at.getTime() - b.at.getTime());
    const lastAt = past[0]?.at ?? null;
    const nextAt = upcoming[0]?.at ?? null;
    const sw = usable.get(def.key) ?? { on: 0, total: def.skills.length };
    const recent = lastAt !== null && now.getTime() - lastAt.getTime() <= WORKING_WINDOW_MS;
    const status: HubAgentStatus =
      sw.on === 0 && remaining === 0 && !recent ? 'paused' : waiting > 0 ? 'awaiting' : running > 0 || recent ? 'working' : 'sleeping';
    const current =
      mine.find((e) => e.state === 'running') ?? mine.find((e) => e.state === 'wait') ?? upcoming[0] ?? past[0] ?? null;
    const total = completed + remaining;
    return {
      key: def.key,
      name: def.name,
      icon: def.icon,
      status,
      task: current?.what ?? def.job,
      job: def.job,
      completed,
      remaining,
      waiting,
      failed,
      progress: total === 0 ? 0 : Math.round((completed / total) * 100),
      lastAt,
      nextAt,
      history: past.slice(0, 3).map((e) => ({ at: e.at, what: e.what })),
      today: [...mine].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(-40).map((e) => ({ key: e.key, at: e.at, what: e.what, note: e.note, state: e.state })),
      error: mine.filter((e) => e.state === 'bad').sort((a, b) => b.at.getTime() - a.at.getTime())[0]?.note ?? (failed ? 'Something failed today.' : null),
      skillsOn: sw.on,
      skillsTotal: sw.total,
    };
  });
}

/** Null: this person may not see automatic work. */
export async function hubWorkforce(db: Db, actor: Actor, now = new Date()): Promise<HubWorkforce | null> {
  const [today, switches] = await Promise.all([
    hubEvents(db, actor, { date: null, days: 1 }),
    listSkillSwitches(db, actor).catch((err: unknown) => {
      if (err instanceof SkillSwitchError) return null;
      throw err;
    }),
  ]);
  if (!today) return null;
  const usable = new Map<HubAgentKey, { on: number; total: number }>();
  for (const def of HUB_AGENTS) {
    const held = switches ? switches.skills.filter((s) => (def.skills as readonly string[]).includes(s.key)) : [];
    usable.set(def.key, { on: switches ? held.filter((s) => skillIsUsable(s, switches.holder)).length : 0, total: held.length || def.skills.length });
  }
  return {
    agents: buildWorkforce(today.events, usable, now),
    timeZone: today.timeZone,
    mayPause: Boolean(actor.agencyId && can(actor, 'skill_switch:manage', { type: 'skill_switch', agencyId: actor.agencyId })),
  };
}

/**
 * Pause an agent: every one of its skills this person holds is switched off, together, each through the switch's own
 * `can()` check. Resuming is done skill by skill on Skills — switching everything back on at once could start texts
 * or calls nobody chose (ADR 0130).
 */
export async function pauseHubAgent(db: Db, actor: Actor, key: string): Promise<void> {
  if (!isHubAgentKey(key)) throw new HubError('not_found', 'That agent was not found.');
  const def = hubAgent(key);
  const switches = await listSkillSwitches(db, actor).catch((err: unknown) => {
    if (err instanceof SkillSwitchError) throw new HubError('forbidden', err.message);
    throw err;
  });
  const held = switches.skills.filter((s) => (def.skills as readonly string[]).includes(s.key) && s.on);
  await db.transaction(async (tx: DbOrTx) => {
    for (const s of held) {
      await setSkillSwitch(tx, actor, s.key, false).catch((err: unknown) => {
        if (err instanceof SkillSwitchError) throw new HubError('forbidden', err.message);
        throw err;
      });
    }
  });
}
