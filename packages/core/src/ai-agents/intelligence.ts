import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { proposedAction, type Db } from '@repo/db';
import { listAppointments } from '../appointments/appointments';
import { APPOINTMENT_TYPE_LABELS } from '../appointments/appointment-schema';
import type { ProposalCard } from '../assistant/schema';
import { listHubRecommendations, type HubRecommendation } from '../live-hub/recommendations';
import { can, type Actor } from '../permissions';
import { listEveryAutomation, type AutomationRow } from '../recurring/list';
import type { AiAgentDef } from './catalog';

/**
 * An agent's "Intelligence" (ADR 0132), the user's four definitions, every row from SQL through the platform's own
 * readers and their can() rules:
 * - Upcoming: main events ahead — this person's calendar.
 * - Scheduled: this agent's work set for later or waiting — its cards, and its routines' next runs.
 * - Reminders: AI recommendations for this agent's skills.
 * - Routines: what repeats, with on/off.
 */

export type AgentUpcoming = {
  id: string;
  title: string;
  type: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  location: string | null;
  meetingUrl: string | null;
  contactId: string | null;
  contactName: string | null;
  notes: string | null;
  /** Someone else's, for an owner or admin who sees the agency's calendar. */
  agentName: string | null;
};

export async function agentUpcoming(db: Db, actor: Actor, opts: { limit?: number; now?: Date } = {}): Promise<AgentUpcoming[]> {
  const now = opts.now ?? new Date();
  const page = await listAppointments(db, actor, { when: 'upcoming', limit: Math.min(Math.max(opts.limit ?? 50, 1), 100), now }).catch(() => null);
  return (page?.rows ?? [])
    .filter((a) => !a.participants.some((p) => p.userId === actor.userId && p.declined))
    .map((a) => ({
      id: a.id,
      title: a.title,
      type: APPOINTMENT_TYPE_LABELS[a.type] ?? a.type,
      status: a.status,
      startsAt: a.startsAt,
      endsAt: a.endsAt,
      timezone: a.timezone,
      location: a.location,
      meetingUrl: a.meetingUrl,
      contactId: a.contactId,
      contactName: a.contactName,
      notes: a.notes,
      agentName: a.assignedAgentId && a.assignedAgentId !== actor.userId ? a.assignedAgentName : null,
    }));
}

/** A card or a routine's next run, in the design's words. */
export type ScheduledState = 'awaiting' | 'scheduled' | 'running' | 'sent' | 'cancelled' | 'failed';

export type AgentScheduled = {
  key: string;
  source: 'card' | 'routine';
  id: string;
  title: string;
  /** The card's tool, or the routine's skill in words. */
  kind: string;
  state: ScheduledState;
  /** When it runs (scheduled, routine; awaiting with a send time), ran (sent, failed) or was made (awaiting without one, cancelled). */
  at: Date | null;
  /** The send time the card or routine carries, if any: "Sends" on a waiting card rather than "Made". */
  runAt: Date | null;
  card: ProposalCard | null;
  error: string | null;
  conversationId: string | null;
  /** An email card that still waits: its subject and body may be changed (Live Hub's rule). */
  editable: boolean;
};

export function scheduledStateOf(status: string, expiresAt: Date | null, now: Date): ScheduledState {
  if (status === 'proposed') return expiresAt && expiresAt <= now ? 'cancelled' : 'awaiting';
  if (status === 'scheduled') return 'scheduled';
  if (status === 'approved' || status === 'running' || status === 'blocked') return 'running';
  if (status === 'done') return 'sent';
  if (status === 'failed') return 'failed';
  return 'cancelled';
}

const ORDER: Record<ScheduledState, number> = { awaiting: 0, scheduled: 1, running: 2, failed: 3, sent: 4, cancelled: 5 };

/** Waiting and future first (soonest first), then what already happened (newest first). Pure, for the test. */
export function sortScheduled(rows: readonly AgentScheduled[]): AgentScheduled[] {
  const ahead = (r: AgentScheduled) => ORDER[r.state] <= ORDER.running;
  return [...rows].sort((a, b) => {
    if (ahead(a) !== ahead(b)) return ahead(a) ? -1 : 1;
    const ta = a.at?.getTime() ?? 0;
    const tb = b.at?.getTime() ?? 0;
    return ahead(a) ? ORDER[a.state] - ORDER[b.state] || ta - tb || a.key.localeCompare(b.key) : tb - ta || a.key.localeCompare(b.key);
  });
}

/**
 * The agent's cards — this person's own, the only ones they may decide (`proposed_action:decide`, Live Hub's rule) —
 * from the last 30 days and everything still ahead, plus its active routines' next runs. One statement for the cards.
 */
export async function agentScheduledCards(db: Db, actor: Actor, agent: AiAgentDef, opts: { limit?: number; now?: Date } = {}): Promise<AgentScheduled[]> {
  const now = opts.now ?? new Date();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const mayDecide = Boolean(actor.agencyId) && can(actor, 'proposed_action:decide', { type: 'proposed_action', agencyId: actor.agencyId ?? undefined, ownerId: actor.userId });
  const cards =
    mayDecide && agent.tools.length
      ? await db
          .select({
            id: proposedAction.id,
            tool: proposedAction.tool,
            status: proposedAction.status,
            card: proposedAction.card,
            runAt: proposedAction.runAt,
            createdAt: proposedAction.createdAt,
            decidedAt: proposedAction.decidedAt,
            finishedAt: proposedAction.finishedAt,
            expiresAt: proposedAction.expiresAt,
            error: proposedAction.error,
            conversationId: proposedAction.conversationId,
          })
          .from(proposedAction)
          .where(
            and(
              eq(proposedAction.agencyId, actor.agencyId as string),
              eq(proposedAction.userId, actor.userId),
              inArray(proposedAction.tool, [...agent.tools]),
              sql`(${proposedAction.status} in ('scheduled', 'approved', 'running', 'blocked') or ${proposedAction.createdAt} > now() - interval '30 days')`,
            ),
          )
          .orderBy(desc(proposedAction.createdAt), desc(proposedAction.id))
          .limit(limit)
      : [];
  return cards.map((r): AgentScheduled => {
    const state = scheduledStateOf(r.status, r.expiresAt, now);
    const card = r.card as ProposalCard;
    return {
      key: `card:${r.id}`,
      source: 'card',
      id: r.id,
      title: card?.title ?? r.tool,
      kind: r.tool,
      state,
      // Waiting or booked: when it will go (a waiting card can carry its send time); done: when it finished.
      at:
        state === 'scheduled' || state === 'awaiting'
          ? (r.runAt ?? r.createdAt)
          : state === 'sent' || state === 'failed'
            ? (r.finishedAt ?? r.decidedAt)
            : state === 'running'
              ? (r.decidedAt ?? r.createdAt)
              : (r.decidedAt ?? r.createdAt),
      runAt: r.runAt ?? null,
      card: card ?? null,
      error: r.error,
      conversationId: r.conversationId,
      editable: state === 'awaiting' && r.tool === 'send_email',
    };
  });
}

/** The cards with the routines' next runs, in Scheduled's order. Pure, for the test. */
export function mergeScheduled(cards: readonly AgentScheduled[], routines: readonly AutomationRow[]): AgentScheduled[] {
  const fromRoutines: AgentScheduled[] = routines
    .filter((r) => r.state === 'active' && r.nextAt)
    .map((r) => ({
      key: `routine:${r.key}`,
      source: 'routine',
      id: r.key,
      title: r.name,
      kind: r.skill,
      state: 'scheduled',
      at: new Date(r.nextAt as string),
      runAt: new Date(r.nextAt as string),
      card: null,
      error: null,
      conversationId: r.conversationId,
      editable: false,
    }));
  return sortScheduled([...cards, ...fromRoutines]);
}

/**
 * The agent's recommendations: what its own detectors found, then Live Hub's tips and signals of the same hub agent.
 * Pure, for the test.
 */
export function remindersFor(agent: AiAgentDef, rows: readonly HubRecommendation[]): HubRecommendation[] {
  return rows.filter((r) => (r.source === 'opportunity' ? (agent.opportunities as readonly string[]).includes(r.kind) : agent.hub !== null && r.agent === agent.hub));
}

export async function agentReminders(db: Db, actor: Actor, agent: AiAgentDef, opts: { now?: Date; timeZone?: string } = {}): Promise<HubRecommendation[]> {
  if (!agent.opportunities.length && !agent.hub) return [];
  const { rows } = await listHubRecommendations(db, actor, { limit: 100, ...(opts.now ? { now: opts.now } : {}), ...(opts.timeZone ? { timeZone: opts.timeZone } : {}) }).catch((err) => {
    console.error('[ai-agents] reminders failed', err instanceof Error ? err.message : err);
    return { rows: [] as HubRecommendation[] };
  });
  return remindersFor(agent, rows);
}

/** What repeats under this agent: repeating automations and workflows whose skill is its card. Pure, for the test. */
export function routinesFor(agent: AiAgentDef, rows: readonly AutomationRow[]): AutomationRow[] {
  return rows.filter((r) => (r.source === 'recurring' || r.source === 'workflow') && r.skillKey !== null && (r.skillKey === agent.key || (agent.skills as readonly string[]).includes(r.skillKey)));
}

export async function agentRoutines(db: Db, actor: Actor, agent: AiAgentDef): Promise<AutomationRow[]> {
  return routinesFor(agent, await listEveryAutomation(db, actor));
}

export type AgentIntelligence = {
  upcoming: AgentUpcoming[];
  scheduled: AgentScheduled[];
  reminders: HubRecommendation[];
  routines: AutomationRow[];
};

/** All four sections at once: four readers side by side; the routines also give Scheduled their next runs. */
export async function agentIntelligence(db: Db, actor: Actor, agent: AiAgentDef, opts: { now?: Date } = {}): Promise<AgentIntelligence> {
  const now = opts.now ?? new Date();
  const [upcoming, routines, reminders, cards] = await Promise.all([
    agentUpcoming(db, actor, { limit: 20, now }),
    agentRoutines(db, actor, agent),
    agentReminders(db, actor, agent, { now }),
    agentScheduledCards(db, actor, agent, { now }),
  ]);
  return { upcoming, scheduled: mergeScheduled(cards, routines), reminders, routines };
}
