import { describe, expect, it } from 'vitest';
import type { MailThreadRow } from '../mail/threads';
import type { SmsConversationRow } from '../phone/sms';
import type { SocialConversationRow } from '../social/replies';
import { channelStates, commsStats, filterConvos, parseConvoKey, toConvoRows, WAITING_MS, type PersonFacts } from './centre';

/** ADR 0135: the Communication Centre's list, cards and channel counts from plain rows. */

const now = new Date('2026-12-24T03:00:00Z'); // 2pm in Sydney
const T = '11111111-1111-4111-8111-111111111111';
const N = '22222222-2222-4222-8222-222222222222';
const S = '33333333-3333-4333-8333-333333333333';
const C = '44444444-4444-4444-8444-444444444444';

const email = (over: Partial<MailThreadRow> = {}): MailThreadRow => ({
  id: T, subject: 'Enquiry: 24 Park Ave', contactName: 'Sarah Williams', contactEmail: 'sarah@example.com', leadId: 'l1', leadKind: 'inspection', leadStatus: 'new',
  contactId: C, assigneeName: null, preview: 'Is it still available?', lastFromUs: false, lastMessageAt: new Date(now.getTime() - 20 * 60_000), unread: true, ...over,
});
const text = (over: Partial<SmsConversationRow> = {}): SmsConversationRow => ({
  phoneNumberId: N, counterpart: '+61412345678', display: '0412 345 678', contactId: null, contactName: null, agentName: 'Daniel Smith',
  lastBody: 'Thanks', lastDirection: 'out', lastAt: new Date(now.getTime() - 60 * 60_000), unread: false, ...over,
});
const social = (over: Partial<SocialConversationRow> = {}): SocialConversationRow => ({
  identityId: S, platform: 'instagram', senderName: 'emma.t', contactId: null, contactName: null, pageName: 'Harbour Realty', kind: 'dm', intent: 'buying',
  preview: 'Can I book a viewing?', lastFromUs: false, lastAt: new Date(now.getTime() - 5 * 60_000), lastInAt: new Date(now.getTime() - 5 * 60_000), unread: true, ...over,
});
const people = (m: Record<string, PersonFacts> = {}) => new Map(Object.entries(m));

describe('toConvoRows', () => {
  it('one list across email, texts and Instagram, newest first, each with its own key', () => {
    const rows = toConvoRows({ emails: [email()], texts: [text()], social: [social()], people: people() });
    expect(rows.map((r) => r.key)).toEqual([`social:${S}`, `email:${T}`, `sms:${N}:+61412345678`]);
    expect(rows.map((r) => r.channel)).toEqual(['instagram', 'email', 'sms']);
    expect(rows[1]).toMatchObject({ name: 'Sarah Williams', tag: 'Inspection', waitingSince: email().lastMessageAt });
  });

  it('who has it: the lead’s agent, else the contact’s; a text is the number’s agent; a sender with no contact has nobody', () => {
    const p = people({ [C]: { assigneeName: 'Daniel Smith', likelihood: null, urgentLead: false } });
    const [s, e, t] = toConvoRows({ emails: [email()], texts: [text()], social: [social()], people: p });
    expect(e!.assigneeName).toBe('Daniel Smith');
    expect(t!.assigneeName).toBe('Daniel Smith');
    expect(s!.assigneeName).toBeNull();
    expect(toConvoRows({ emails: [email({ assigneeName: 'Lead Agent' })], texts: [], social: [], people: p })[0]!.assigneeName).toBe('Lead Agent');
  });

  it('hot: marked Very likely by a person, or the AI read their open lead as urgent (and says so)', () => {
    const marked = toConvoRows({ emails: [email()], texts: [], social: [], people: people({ [C]: { assigneeName: null, likelihood: 'very_likely', urgentLead: true } }) })[0]!;
    expect(marked).toMatchObject({ hot: true, hotByAi: false });
    const ai = toConvoRows({ emails: [email()], texts: [], social: [], people: people({ [C]: { assigneeName: null, likelihood: 'likely', urgentLead: true } }) })[0]!;
    expect(ai).toMatchObject({ hot: true, hotByAi: true });
    const no = toConvoRows({ emails: [email()], texts: [], social: [], people: people({ [C]: { assigneeName: null, likelihood: 'low', urgentLead: false } }) })[0]!;
    expect(no.hot).toBe(false);
  });

  it('answered last by us is not waiting', () => {
    expect(toConvoRows({ emails: [email({ lastFromUs: true })], texts: [], social: [], people: people() })[0]!.waitingSince).toBeNull();
    expect(toConvoRows({ emails: [], texts: [text()], social: [], people: people() })[0]!.waitingSince).toBeNull();
  });
});

describe('commsStats and channels', () => {
  const rows = toConvoRows({
    emails: [email()],
    texts: [text(), text({ counterpart: '+61400000000', lastDirection: 'in', unread: true, lastAt: new Date(now.getTime() - 2 * WAITING_MS) })],
    social: [social(), social({ identityId: '55555555-5555-4555-8555-555555555555', platform: 'facebook', preview: 'Send the brochure', unread: false, lastAt: new Date('2026-12-20T00:00:00Z'), lastInAt: new Date('2026-12-20T00:00:00Z') })],
    people: people({ [C]: { assigneeName: null, likelihood: 'very_likely', urgentLead: false } }),
  });

  it('the cards: conversations and today (Sydney), unread and waiting over 15 minutes, unassigned, priority', () => {
    expect(commsStats(rows, now)).toEqual({ conversations: 5, today: 4, unread: 3, waiting: 2, unassigned: 3, unassignedUnread: 2, priority: 1 });
  });

  it('every channel drawn; live ones counted by unread; the rest not connected', () => {
    const ch = channelStates(rows, new Set(['email', 'sms', 'instagram', 'facebook']));
    expect(ch.map((c) => [c.channel, c.connected, c.unread])).toEqual([
      ['email', true, 1], ['sms', true, 1], ['whatsapp', false, 0], ['instagram', true, 1], ['facebook', true, 0], ['tiktok', false, 0], ['x', false, 0],
    ]);
  });

  it('filters by channel and by name or message', () => {
    expect(filterConvos(rows, { channel: 'sms' })).toHaveLength(2);
    expect(filterConvos(rows, { q: 'VIEWING' }).map((r) => r.channel)).toEqual(['instagram']);
    expect(filterConvos(rows, { q: 'sarah' }).map((r) => r.channel)).toEqual(['email']);
  });
});

describe('parseConvoKey', () => {
  it('reads the three kinds and refuses anything else', () => {
    expect(parseConvoKey(`email:${T}`)).toEqual({ channel: 'email', threadId: T });
    expect(parseConvoKey(`social:${S}`)).toEqual({ channel: 'social', identityId: S });
    expect(parseConvoKey(`sms:${N}:+61412345678`)).toEqual({ channel: 'sms', phoneNumberId: N, counterpart: '+61412345678' });
    for (const bad of ['', 'email:nope', `sms:${N}:abc`, `email:${T}:x`, `fax:${T}`, null]) expect(parseConvoKey(bad)).toBeNull();
  });
});
