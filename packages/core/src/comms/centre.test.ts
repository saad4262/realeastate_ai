import { describe, expect, it, vi } from 'vitest';
import type { MailThreadRow } from '../mail/threads';
import type { SmsConversationRow } from '../phone/sms';
import type { SocialConversationRow } from '../social/replies';
import type { Db } from '@repo/db';
import { listMailThreads } from '../mail/threads';
import { listSmsConversations } from '../phone/sms';
import { listSocialConversations } from '../social/replies';
import { channelStates, commsStats, emailMessages, filterConvos, listCommunication, parseConvoKey, toConvoRows, WAITING_MS, type PersonFacts } from './centre';

vi.mock('../mail/threads', async (orig) => ({ ...(await orig<typeof import('../mail/threads')>()), listMailThreads: vi.fn() }));
vi.mock('../phone/sms', async (orig) => ({ ...(await orig<typeof import('../phone/sms')>()), listSmsConversations: vi.fn() }));
vi.mock('../social/replies', async (orig) => ({ ...(await orig<typeof import('../social/replies')>()), listSocialConversations: vi.fn() }));

/** ADR 0135: the Communication Centre's list, cards and channel counts from plain rows. */

const now = new Date('2026-12-24T03:00:00Z'); // 2pm in Sydney
const T = '11111111-1111-4111-8111-111111111111';
const N = '22222222-2222-4222-8222-222222222222';
const S = '33333333-3333-4333-8333-333333333333';
const C = '44444444-4444-4444-8444-444444444444';

const email = (over: Partial<MailThreadRow> = {}): MailThreadRow => ({
  id: T, subject: 'Enquiry: 24 Park Ave', contactName: 'Sarah Williams', contactEmail: 'sarah@example.com', leadId: 'l1', leadKind: 'inspection', leadStatus: 'new',
  contactId: C, assignedTo: null, assigneeName: null, preview: 'Is it still available?', lastFromUs: false, lastMessageAt: new Date(now.getTime() - 20 * 60_000), unread: true, ...over,
});
const text = (over: Partial<SmsConversationRow> = {}): SmsConversationRow => ({
  phoneNumberId: N, counterpart: '+61412345678', display: '0412 345 678', contactId: null, contactName: null, agentId: 'u-daniel', agentName: 'Daniel Smith',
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

describe('the inbox folders over every channel', () => {
  const ME = 'u-me';
  const p = people({ [C]: { assigneeName: 'Me', assigneeId: ME, likelihood: null, urgentLead: false } });
  const rows = toConvoRows({
    me: ME,
    emails: [
      email({ id: 'e-lead-mine', assignedTo: ME }),
      email({ id: 'e-lead-other', assignedTo: 'u-other', contactId: C }),
      email({ id: 'e-offer', leadKind: 'offer', assignedTo: 'u-other', unread: false }),
      email({ id: 'e-mailbox', leadId: null, leadKind: null, contactId: C, unread: false }),
    ],
    texts: [text({ agentId: ME, counterpart: '+61400000001' }), text({ agentId: 'u-other', counterpart: '+61400000002' })],
    social: [social({ contactId: C })],
    people: p,
  });
  const ids = (f: Parameters<typeof filterConvos>[1]['folder']) => filterConvos(rows, { folder: f }).map((r) => r.key).sort();

  it('Assigned to me: the lead’s agent decides (not the contact’s), mail with no lead goes by the contact, a text by its number', () => {
    expect(ids('mine')).toEqual(['email:e-lead-mine', 'email:e-mailbox', `sms:${N}:+61400000001`, `social:${S}`].sort());
  });
  it('Offers, Agency mailbox and Unread', () => {
    expect(ids('offers')).toEqual(['email:e-offer']);
    expect(ids('general')).toEqual(['email:e-mailbox']);
    expect(ids('unread')).toEqual(['email:e-lead-mine', 'email:e-lead-other', `social:${S}`].sort());
  });
  it('nobody looking: nothing is "mine"', () => {
    expect(toConvoRows({ emails: [email({ assignedTo: ME })], texts: [], social: [], people: p }).some((r) => r.mine)).toBe(false);
  });
});

describe('emailMessages', () => {
  const lead = { id: 'l1', kind: 'enquiry' as const, status: 'new' as const, assignedTo: null, assigneeName: null, listingId: null, propertyId: 'p1', address: '1 Park Ave', phone: null, message: 'Is it still available?', createdAt: new Date('2026-12-01T00:00:00Z') };
  const msg = (over: Record<string, unknown>) => ({ id: 'm1', direction: 'in', channel: null, status: 'received', fromEmail: 'a@b.c', fromName: null, toEmails: [], text: '', html: null, authorName: null, attachments: [], error: null, sentVia: null, failedViaGmail: false, createdAt: new Date('2026-12-02T00:00:00Z'), ...over }) as never;

  it('the form message opens the conversation; their quoted history is cut; our failure and how ours went are kept', () => {
    const out = emailMessages({
      lead,
      messages: [
        msg({ id: 'm1', text: 'Saturday works.\n\nOn Mon, 1 Dec 2026, Agent wrote:\n> Would Saturday suit?' }),
        msg({ id: 'm2', direction: 'out', status: 'failed', error: 'Mailbox full', text: 'See you then', authorName: 'Dan' }),
        msg({ id: 'm3', direction: 'out', status: 'sent', sentVia: 'Sent from their Gmail', text: 'Confirmed', authorName: 'Dan' }),
      ],
    });
    expect(out.map((m) => m.id)).toEqual(['lead:l1', 'm1', 'm2', 'm3']);
    expect(out[0]).toMatchObject({ direction: 'in', text: 'Is it still available?', note: 'via the enquiry form' });
    expect(out[1]!.text).toBe('Saturday works.');
    expect(out[2]).toMatchObject({ failed: 'Mailbox full', byName: 'Dan' });
    expect(out[3]!.note).toBe('Sent from their Gmail');
  });
  it('no lead (the agency mailbox): just the emails', () => {
    expect(emailMessages({ lead: null, messages: [msg({ text: 'Hello' })] }).map((m) => m.text)).toEqual(['Hello']);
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

describe('listCommunication: one source failing leaves the others', () => {
  const owner = { userId: 'u-owner', agencyId: 'a1', membershipRole: 'owner' as const };
  const db = { execute: vi.fn(async () => [{ has_number: false, facebook: true, instagram: false, people: null }]) } as unknown as Db;

  it('lists the email when the social reader throws (production before migration 0127), and names what failed', async () => {
    vi.mocked(listMailThreads).mockResolvedValue({ rows: [email()], folders: { offers: true, general: true } } as unknown as Awaited<ReturnType<typeof listMailThreads>>);
    vi.mocked(listSmsConversations).mockResolvedValue([text()]);
    vi.mocked(listSocialConversations).mockRejectedValue(new Error('relation "social_reply" does not exist'));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const c = await listCommunication(db, owner, now);
    expect(c.rows.map((r) => r.channel).sort()).toEqual(['email', 'sms']);
    expect(c.failed).toEqual(['Facebook & Instagram']);
    expect(c.stats.unread).toBe(1);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('lists texts and social when the email reader throws, and email and social when texts throw', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(listSocialConversations).mockResolvedValue([social()]);
    vi.mocked(listSmsConversations).mockResolvedValue([text({ unread: true })]);
    vi.mocked(listMailThreads).mockRejectedValue(new Error('timeout'));
    let c = await listCommunication(db, owner, now);
    expect(c.rows.map((r) => r.channel).sort()).toEqual(['instagram', 'sms']);
    expect(c.failed).toEqual(['Email']);
    expect(c.stats.unread).toBe(2);
    expect(c.folders).toEqual(['unread', 'mine']);
    vi.mocked(listMailThreads).mockResolvedValue({ rows: [email()], folders: { offers: true, general: true } } as unknown as Awaited<ReturnType<typeof listMailThreads>>);
    vi.mocked(listSmsConversations).mockRejectedValue(new Error('timeout'));
    c = await listCommunication(db, owner, now);
    expect(c.rows.map((r) => r.channel).sort()).toEqual(['email', 'instagram']);
    expect(c.failed).toEqual(['Texts']);
    expect(c.channels.find((x) => x.channel === 'email')?.unread).toBe(1);
    err.mockRestore();
  });

  it('keeps the list when the client-details query fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(listSmsConversations).mockResolvedValue([text()]);
    const broken = { execute: vi.fn(async () => { throw new Error('boom'); }) } as unknown as Db;
    const c = await listCommunication(broken, owner, now);
    expect(c.rows).toHaveLength(3);
    expect(c.failed).toEqual(['Client details']);
    err.mockRestore();
  });

  it('fails nothing when every source loads', async () => {
    vi.mocked(listSocialConversations).mockResolvedValue([social()]);
    const c = await listCommunication(db, owner, now);
    expect(c.failed).toEqual([]);
    expect(c.rows).toHaveLength(3);
  });
});
