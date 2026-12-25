import { describe, expect, it } from 'vitest';
import type { Db, DbOrTx } from '@repo/db';
import type { IntentFact } from '../intent/signals';
import type { Actor } from '../permissions';
import type { ProposalCard } from '../assistant/schema';
import { agentOfOpportunity, agentOfTool, HUB_AGENTS, HUB_AGENT_KEYS, priorityOf } from './agents';
import { editedEmailCard, editProposedEmail, HubError } from './approvals';
import type { HubEvent, HubEventState } from './events';
import { resolveHubSignal, signalRecommendation, signalWeek, SIGNAL_DECISION_KIND, tipRecommendation, TIP_KINDS } from './recommendations';
import { parseHubPins, pinnedDashboards, MAX_HUB_PINS } from './pins';
import { buildWorkforce, hubConnections, mayPauseHubAgents, WORKING_WINDOW_MS } from './workforce';
import { isOpenChatScope } from '../assistant/chat-scopes';

const AG = '11111111-1111-1111-1111-111111111111';
const ME = '22222222-2222-2222-2222-222222222222';
const OTHER = '33333333-3333-3333-3333-333333333333';
const CARD = '44444444-4444-4444-4444-444444444444';
const NOW = new Date('2026-12-23T03:00:00Z');

describe('the six agents (ADR 0130)', () => {
  it('no tool and no skill belongs to two agents', () => {
    const tools = HUB_AGENTS.flatMap((a) => a.tools);
    const skills = HUB_AGENTS.flatMap((a) => a.skills);
    expect(new Set(tools).size).toBe(tools.length);
    expect(new Set(skills).size).toBe(skills.length);
    expect(HUB_AGENTS.map((a) => a.key)).toEqual([...HUB_AGENT_KEYS]);
  });

  it('a card goes to the agent whose tool it is; an unknown tool to none', () => {
    expect(agentOfTool('send_email')).toBe('email');
    expect(agentOfTool('draft_social_post')).toBe('marketing');
    expect(agentOfTool('no_such_tool')).toBeNull();
  });

  it('priority and agent of a recommendation are fixed by its kind', () => {
    expect(priorityOf('unanswered_mail')).toBe('high');
    expect(priorityOf('repeat_interest')).toBe('medium');
    expect(priorityOf('cold_contact')).toBe('low');
    expect(agentOfOpportunity('buyer_match')).toBe('lead');
    expect(agentOfOpportunity('sale_anniversary')).toBe('monitor');
  });
});

const ev = (agent: HubEvent['agent'], state: HubEventState, minutesAgo: number, what = 'x'): HubEvent => ({
  key: `card:${agent}${state}${minutesAgo}`,
  source: 'card',
  id: CARD,
  agent,
  state,
  at: new Date(NOW.getTime() - minutesAgo * 60_000),
  what,
  note: state === 'bad' ? 'The mail server said no.' : null,
  owner: null,
  mine: true,
});
const allOn = new Map(HUB_AGENT_KEYS.map((k) => [k, { on: 1, total: 1 }] as const));

describe('who may pause an agent (the agent console’s Live Hub)', () => {
  it('an owner pauses the agency’s switches and an agent their own; read-only and no agency may not', () => {
    expect(mayPauseHubAgents({ userId: ME, agencyId: AG, membershipRole: 'owner' })).toBe(true);
    expect(mayPauseHubAgents({ userId: ME, agencyId: AG, membershipRole: 'agent' })).toBe(true);
    expect(mayPauseHubAgents({ userId: ME, agencyId: AG, membershipRole: 'read_only' })).toBe(false);
    expect(mayPauseHubAgents({ userId: ME })).toBe(false);
  });
});

describe('Your AI Workforce, from today’s events', () => {
  it('counts and progress come from the events only', () => {
    const email = buildWorkforce([ev('email', 'done', 90), ev('email', 'done', 80), ev('email', 'done', 70), ev('email', 'todo', -30)], allOn, NOW)[0]!;
    expect(email).toMatchObject({ completed: 3, remaining: 1, progress: 75, status: 'sleeping' });
    expect(email.nextAt?.getTime()).toBe(NOW.getTime() + 30 * 60_000);
  });

  it('waiting for approval beats working; something just done is working', () => {
    const [email, lead] = buildWorkforce([ev('email', 'wait', 5), ev('email', 'done', 1), ev('lead', 'done', WORKING_WINDOW_MS / 60_000 - 1)], allOn, NOW);
    expect(email!.status).toBe('awaiting');
    expect(lead!.status).toBe('working');
  });

  it('every skill off and nothing pending is paused; nothing today is 0%, not 100%', () => {
    const off = new Map(HUB_AGENT_KEYS.map((k) => [k, { on: 0, total: 2 }] as const));
    const view = buildWorkforce([], off, NOW);
    expect(view.every((a) => a.status === 'paused' && a.progress === 0)).toBe(true);
  });

  it('the error shown is the newest failure, in its own words', () => {
    const [email] = buildWorkforce([ev('email', 'bad', 30)], allOn, NOW);
    expect(email!.error).toBe('The mail server said no.');
    expect(email!.failed).toBe(1);
  });
});

const card: ProposalCard = {
  title: 'Email Sara',
  contact: { id: 'c1', name: 'Sara Khan' },
  lines: [
    { label: 'To', value: 'sara@example.com' },
    { label: 'Subject', value: 'Old' },
  ],
  text: { label: 'Email', value: 'Old body $500,000' },
  notes: [],
  figures: ['$500,000'],
};

describe('editing an email card before approval', () => {
  it('subject, body and the figures to check all follow the edit', () => {
    const out = editedEmailCard(card, 'New subject', 'Now 3 bedrooms');
    expect(out.lines[1]!.value).toBe('New subject');
    expect(out.text!.value).toBe('Now 3 bedrooms');
    expect(out.figures).not.toContain('$500,000');
    expect(out.notes).toEqual(['Changed by you before approval.']);
    expect(editedEmailCard(out, 'a', 'b').notes).toHaveLength(1);
  });

  function fakeDb(row: Record<string, unknown>): DbOrTx {
    const chain = { from: () => chain, where: () => chain, limit: async () => [row] };
    return {
      select: () => chain,
      update: () => {
        throw new Error('must not write');
      },
    } as unknown as DbOrTx;
  }
  const row = { id: CARD, agencyId: AG, userId: OTHER, tool: 'send_email', status: 'proposed', args: {}, card, expiresAt: new Date(NOW.getTime() + 3_600_000) };
  const input = { subject: 'Hi', body: 'Hello' };

  it('an owner who is not the card’s author may not change it', async () => {
    const owner: Actor = { userId: ME, agencyId: AG, membershipRole: 'owner' };
    await expect(editProposedEmail(fakeDb(row), owner, CARD, input, NOW)).rejects.toSatisfy((e) => e instanceof HubError && (e.code === 'forbidden' || e.code === 'not_found'));
  });

  it('another agent does not even learn the card exists', async () => {
    const agent: Actor = { userId: ME, agencyId: AG, membershipRole: 'agent' };
    await expect(editProposedEmail(fakeDb(row), agent, CARD, input, NOW)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('a read-only author may not change it either', async () => {
    const readOnly: Actor = { userId: OTHER, agencyId: AG, membershipRole: 'read_only' };
    await expect(editProposedEmail(fakeDb(row), readOnly, CARD, input, NOW)).rejects.toBeInstanceOf(HubError);
  });

  it('only an email card, only while it waits', async () => {
    const me: Actor = { userId: OTHER, agencyId: AG, membershipRole: 'agent' };
    await expect(editProposedEmail(fakeDb({ ...row, tool: 'send_template_sms' }), me, CARD, input, NOW)).rejects.toMatchObject({ code: 'conflict' });
    await expect(editProposedEmail(fakeDb({ ...row, status: 'approved' }), me, CARD, input, NOW)).rejects.toMatchObject({ code: 'conflict' });
    await expect(editProposedEmail(fakeDb({ ...row, expiresAt: NOW }), me, CARD, input, NOW)).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('the homepage shortlist', () => {
  const D = (n: number) => ({ id: `${n}0000000-0000-4000-8000-000000000000`.slice(0, 36) });
  it('keeps uuids only, no repeats, at most six', () => {
    const ids = Array.from({ length: 8 }, (_, i) => D(i + 1).id);
    expect(parseHubPins(`nope,${ids[0]},${ids[0]?.toUpperCase()},${ids.join(',')}`)).toHaveLength(MAX_HUB_PINS);
    expect(parseHubPins(undefined)).toEqual([]);
  });

  it('shows only dashboards the person may open, in the order chosen; else the newest three', () => {
    const rows = [D(1), D(2), D(3), D(4)];
    expect(pinnedDashboards(rows, [D(3).id, D(9).id, D(1).id])).toEqual({ rows: [D(3), D(1)], chosen: true });
    expect(pinnedDashboards(rows, [D(9).id])).toEqual({ rows: rows.slice(0, 3), chosen: false });
  });
});

describe('interest signals as recommendations (ADR 0130 §7)', () => {
  const fact = (kind: IntentFact['kind'], extra: Partial<IntentFact> = {}): IntentFact => ({
    contactId: CARD, name: 'Sarah Williams', kind, address: '201/76 Barkly St, St Kilda', suburb: 'St Kilda', count: 3, seconds: 0, ...extra,
  });

  it('a decision holds for the week its words describe: Monday, UTC', () => {
    expect(signalWeek(new Date('2026-12-23T03:00:00Z'))).toBe('2026-12-21');
    expect(signalWeek(new Date('2026-12-27T23:59:00Z'))).toBe('2026-12-21');
    expect(signalWeek(new Date('2026-12-28T00:00:00Z'))).toBe('2026-12-28');
  });

  it('words and priority are fixed by the kind; every figure is the fact’s own', () => {
    const sell = signalRecommendation(fact('own_market'), NOW);
    expect(sell).toMatchObject({ id: `signal:own_market:${CARD}`, source: 'signal', label: 'Selling signal', priority: 'high', agent: 'monitor', title: 'Sarah Williams may be thinking of selling' });
    expect(sell.detail).toContain('3 times this week');
    const look = signalRecommendation(fact('repeat_view'), NOW);
    expect(look).toMatchObject({ label: 'Buyer interest', priority: 'medium', agent: 'lead', title: 'Sarah Williams is interested in 201/76 Barkly St, St Kilda' });
    expect(signalRecommendation(fact('social_buy'), NOW)).toMatchObject({ priority: 'high', agent: 'lead', title: 'Sarah Williams is looking to buy' });
    // The question asks for a message that does not reveal the tracking.
    expect(look.ask).toContain('without saying how we know');
  });

  function noWrites(contactRows: unknown[]): Db {
    const chain = { from: () => chain, where: async () => contactRows };
    return {
      select: () => chain,
      insert: () => {
        throw new Error('must not write');
      },
    } as unknown as Db;
  }
  const me: Actor = { userId: ME, agencyId: AG, membershipRole: 'agent' };

  it('resolve refuses a malformed id, an unknown kind, someone with no membership and a contact they cannot read', async () => {
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), me, 'nope', 'done', NOW)).rejects.toMatchObject({ code: 'not_found' });
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), me, `signal:made_up:${CARD}`, 'done', NOW)).rejects.toMatchObject({ code: 'not_found' });
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), me, `signal:repeat_view:${CARD}`, 'open' as never, NOW)).rejects.toMatchObject({ code: 'invalid' });
    // Done/Dismiss is personal, like the bell (opportunity:update): any member for their own, nobody without a membership.
    const outsider = { userId: OTHER, agencyId: AG, membershipRole: null } as unknown as Actor;
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), outsider, `signal:repeat_view:${CARD}`, 'done', NOW)).rejects.toBeInstanceOf(HubError);
    await expect(resolveHubSignal(noWrites([]), me, `signal:repeat_view:${CARD}`, 'dismissed', NOW)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('resolve keeps the decision for this person, this week, as a closed row', async () => {
    let written: Record<string, unknown> | null = null;
    const chain = { from: () => chain, where: async () => [{ id: CARD }] };
    const db = {
      select: () => chain,
      insert: () => ({ values: (v: Record<string, unknown>) => ((written = v), { onConflictDoUpdate: async () => [] }) }),
    } as unknown as Db;
    await resolveHubSignal(db, me, `signal:repeat_view:${CARD}`, 'dismissed', NOW);
    expect(written).toMatchObject({ agencyId: AG, userId: ME, kind: SIGNAL_DECISION_KIND, contactId: CARD, status: 'dismissed', dedupeKey: `signal:${ME}:repeat_view:${CARD}:2026-12-21` });
  });

  it('tips are fixed words over SQL facts, and every kind has an agent and a priority', () => {
    const due = tipRecommendation({ kind: 'follow_up_due', contactId: CARD, name: 'Sarah Williams', due: new Date('2026-12-20T01:00:00Z'), nextAction: 'Send the strata report' }, NOW, 'Australia/Sydney');
    expect(due).toMatchObject({ id: `tip:follow_up_due:${CARD}`, source: 'tip', priority: 'high', agent: 'lead', title: 'Follow up with Sarah Williams' });
    expect(due.detail).toBe('Your next step, due 20 Dec: Send the strata report');
    const quiet = tipRecommendation({ kind: 'quiet_contact', contactId: CARD, name: 'Sarah Williams', days: 21 }, NOW);
    expect(quiet).toMatchObject({ priority: 'medium', agent: 'monitor', title: 'Check in with Sarah Williams' });
    expect(quiet.detail).toContain('21 days');
    expect(tipRecommendation({ kind: 'quiet_contact', contactId: CARD, name: 'X', days: 90 }, NOW).priority).toBe('high');
    expect(tipRecommendation({ kind: 'connect_email' }, NOW)).toMatchObject({ id: 'tip:connect_email:setup', openPath: '/settings/integrations', contactId: null });
    for (const kind of TIP_KINDS) {
      if (kind === 'follow_up_due' || kind === 'quiet_contact') continue;
      const r = tipRecommendation({ kind }, NOW);
      expect(r.title.length).toBeGreaterThan(0);
      expect(HUB_AGENT_KEYS).toContain(r.agent);
      expect(r.ask).not.toMatch(/\d/);
    }
  });

  it('a tip is resolved by its own rule: a known kind, a contact only where it is about one, and readable', async () => {
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), me, 'tip:made_up:idea', 'done', NOW)).rejects.toMatchObject({ code: 'not_found' });
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), me, 'tip:quiet_contact:idea', 'done', NOW)).rejects.toMatchObject({ code: 'not_found' });
    await expect(resolveHubSignal(noWrites([{ id: CARD }]), me, `tip:weekly_social:${CARD}`, 'done', NOW)).rejects.toMatchObject({ code: 'not_found' });
    await expect(resolveHubSignal(noWrites([]), me, `tip:quiet_contact:${CARD}`, 'done', NOW)).rejects.toMatchObject({ code: 'not_found' });
    const outsider = { userId: OTHER, agencyId: AG, membershipRole: null } as unknown as Actor;
    await expect(resolveHubSignal(noWrites([]), outsider, 'tip:weekly_social:idea', 'done', NOW)).rejects.toBeInstanceOf(HubError);
    let written: Record<string, unknown> | null = null;
    const db = {
      select: () => {
        throw new Error('an idea needs no contact');
      },
      insert: () => ({ values: (v: Record<string, unknown>) => ((written = v), { onConflictDoUpdate: async () => [] }) }),
    } as unknown as Db;
    await resolveHubSignal(db, me, 'tip:weekly_social:idea', 'dismissed', NOW);
    expect(written).toMatchObject({ kind: SIGNAL_DECISION_KIND, contactId: null, status: 'dismissed', dedupeKey: `tip:${ME}:weekly_social:weekly_social:2026-12-21` });
  });
});

describe('an agent popup’s accounts', () => {
  const slot = (provider: 'gmail' | 'outlook_mail', state: 'connected' | 'expired' | null, label = 'me@agency.test') => ({
    provider,
    account: state ? { state, accountLabel: label } : null,
  });

  it('lists each provider with an account, connected first, and says what to connect when there is none', () => {
    expect(hubConnections(['gmail', 'outlook_mail'], [slot('gmail', 'expired'), slot('outlook_mail', 'connected')]).map((c) => [c.provider, c.state])).toEqual([
      ['outlook_mail', 'connected'],
      ['gmail', 'expired'],
    ]);
    expect(hubConnections(['gmail', 'outlook_mail'], [slot('gmail', null), slot('outlook_mail', null)])).toEqual([{ provider: 'gmail', label: 'Gmail', state: 'not_connected', account: null }]);
    expect(hubConnections([], [slot('gmail', 'connected')])).toEqual([]);
  });

  it('every agent names its role, and a chat only of the ones a person can open', () => {
    for (const a of HUB_AGENTS) {
      expect(a.role.length).toBeGreaterThan(3);
      if (a.chat) expect(isOpenChatScope(a.chat)).toBe(true);
    }
  });
});
