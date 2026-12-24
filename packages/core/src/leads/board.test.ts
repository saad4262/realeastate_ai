import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { AppointmentView } from '../appointments/appointments';
import type { MailThreadRow } from '../mail/threads';
import type { MissedCallRow } from '../phone/missed-calls';
import type { SmsConversationRow } from '../phone/sms';
import type { SocialMessageRow } from '../social/inbox';
import { BOARD_PAGE_SIZE, filterLeadBoard, listLeadBoard, scoreLead, toBoardRows, type BoardSources } from './board';
import type { LeadRow } from './list-leads';

const now = new Date('2026-12-23T10:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

const lead = (over: Partial<LeadRow> = {}): LeadRow => ({
  id: '0190aaaa-0000-7000-8000-000000000001',
  kind: 'enquiry',
  status: 'new',
  name: 'Sarah Williams',
  email: 'sarah@example.com',
  phone: '+61 412 884 219',
  message: 'Is it still available?',
  offerAmount: null,
  propertyId: 'p1',
  address: '201/76 Barkly St, St Kilda',
  suburb: 'St Kilda',
  state: 'VIC',
  postcode: '3182',
  listingId: 'l1',
  createdAt: ago(1),
  threadId: 't1',
  assignedTo: null,
  assigneeName: null,
  source: 'website',
  contactId: 'c1',
  auctionAt: null,
  outcome: null,
  mayUpdate: true,
  ai: null,
  aiStatus: null,
  ...over,
});

const email = (over: Partial<MailThreadRow> = {}): MailThreadRow => ({
  id: 'e1', subject: 'Selling my home', contactName: 'Elena Rostova', contactEmail: 'elena@example.com', contactId: 'c2',
  leadId: null, leadKind: null, leadStatus: null, assignedTo: null, assigneeName: null, preview: 'Hi there', lastFromUs: false, lastMessageAt: ago(2), unread: true,
  ...over,
});

const text = (over: Partial<SmsConversationRow> = {}): SmsConversationRow => ({
  phoneNumberId: 'n1', counterpart: '+61400111222', display: '0400 111 222', contactId: null, contactName: null, agentId: 'u-mark', agentName: 'Mark Son',
  lastBody: 'Can I see it Saturday?', lastDirection: 'in', lastAt: ago(3), unread: true,
  ...over,
});

const call = (over: Partial<MissedCallRow> = {}): MissedCallRow => ({
  id: 'k1', at: ago(4), from: '+61400333444', display: '0400 333 444', contactId: 'c3', contactName: 'David Thorne', agentName: 'Mark Son',
  phoneNumberId: 'n1', outcome: null, textStatus: null, replied: false, handledAt: null, aiStatus: null, aiReason: null, aiPriority: 'high', aiDueAt: null,
  ...over,
});

const meeting = (over: Partial<AppointmentView> = {}): AppointmentView =>
  ({
    id: 'a1', kind: 'client', contactId: 'c4', contactName: 'Priya Patel', participants: [], title: 'Appraisal at 4/112 Carlisle St',
    type: 'appraisal', status: 'scheduled', startsAt: new Date(now.getTime() + 86_400_000), endsAt: new Date(now.getTime() + 90_000_000),
    timezone: 'Australia/Melbourne', location: null, meetingUrl: null, notes: null, outcome: null, attendees: [], reminderMinutes: null,
    invitationSentAt: null, propertyId: 'p2', propertyAddress: '4/112 Carlisle St, Balaclava', assignedAgentId: 'u1', assignedAgentName: 'John Smith',
    ...over,
  }) as AppointmentView;

const social = (over: Partial<SocialMessageRow> = {}): SocialMessageRow => ({
  id: 's1', platform: 'instagram', kind: 'dm', text: 'Looking to buy in Elwood', sentAt: ago(5), intent: 'buying', intentStatus: 'done',
  pageName: 'Agency', identityId: 'i1', senderName: 'liam.o', contactId: null, contactName: null,
  ...over,
});

const none: BoardSources = { leads: [], emails: [], texts: [], calls: [], appointments: [], social: [] };

describe('toBoardRows (ADR 0134: everything inbound is a lead)', () => {
  it('draws one row per source record, newest first', () => {
    const rows = toBoardRows({ leads: [lead()], emails: [email()], texts: [text()], calls: [call()], appointments: [meeting()], social: [social()] }, now);
    expect(rows.map((r) => r.source)).toEqual(['appraisal', 'enquiry', 'email', 'sms', 'call', 'social']);
    expect(new Set(rows.map((r) => r.ref)).size).toBe(6);
  });

  it('an enquiry through an auction listing is an auction lead; an offer stays an offer', () => {
    const auctionAt = new Date('2027-01-10T00:00:00Z');
    const [a] = toBoardRows({ ...none, leads: [lead({ auctionAt })] }, now);
    expect(a).toMatchObject({ source: 'auction', auctionAt });
    const [o] = toBoardRows({ ...none, leads: [lead({ kind: 'offer', auctionAt, offerAmount: 795000 })] }, now);
    expect(o).toMatchObject({ source: 'offer', auctionAt: null, offerAmount: 795000, role: 'buyer' });
  });

  it('temperature only where something stored says it, and says when that is a model', () => {
    const ai = { intent: 'tenant', urgency: 'high', summary: null, intentWhy: null, urgencyWhy: null, facts: [], dropped: [] };
    const [hot] = toBoardRows({ ...none, leads: [lead({ ai })] }, now);
    expect(hot).toMatchObject({ temp: 'hot', tempByAi: true, role: 'renter' });
    const [plain] = toBoardRows({ ...none, leads: [lead()] }, now);
    expect(plain).toMatchObject({ temp: null, tempByAi: false, role: null });
    const [noted] = toBoardRows({ ...none, emails: [email()] }, now);
    expect(noted!.temp).toBeNull();
  });

  it('stage reads the record: answered is Contacted, a nurture lead Active, a meeting ahead Active, a past one Closed', () => {
    expect(toBoardRows({ ...none, emails: [email({ lastFromUs: true })] }, now)[0]!.stage).toBe('contacted');
    expect(toBoardRows({ ...none, texts: [text()] }, now)[0]!.stage).toBe('new');
    expect(toBoardRows({ ...none, calls: [call({ handledAt: ago(1) })] }, now)[0]!.stage).toBe('contacted');
    expect(toBoardRows({ ...none, leads: [lead({ status: 'nurture' })] }, now)[0]!.stage).toBe('active');
    expect(toBoardRows({ ...none, appointments: [meeting()] }, now)[0]!.stage).toBe('active');
    expect(toBoardRows({ ...none, appointments: [meeting({ endsAt: ago(1), startsAt: ago(1) })] }, now)[0]!.stage).toBe('closed');
  });

  it('a lead closed as converted or lost shows as that; closed with no outcome stays Closed; none has a likelihood', () => {
    const rows = toBoardRows({ ...none, leads: [lead({ status: 'closed', outcome: 'converted' }), lead({ id: 'x4', status: 'closed', outcome: 'lost' }), lead({ id: 'x5', status: 'closed' })] }, now);
    expect(Object.fromEntries(rows.map((r) => [r.ref, [r.stage, r.score]]))).toEqual({
      [`lead:${lead().id}`]: ['converted', null],
      'lead:x4': ['lost', null],
      'lead:x5': ['closed', null],
    });
    const b = filterLeadBoard(rows, { stage: 'converted' }, now);
    expect(b.matching).toBe(1);
    expect(b.counts.closed).toBe(1);
  });

  it('a team meeting is nobody’s lead', () => {
    expect(toBoardRows({ ...none, appointments: [meeting({ kind: 'team', contactId: null })] }, now)).toEqual([]);
  });

  it('a row with no contact keeps where it lives, for the link', () => {
    const [t] = toBoardRows({ ...none, texts: [text()] }, now);
    expect(t).toMatchObject({ contactId: null, home: { type: 'texts', phoneNumberId: 'n1', counterpart: '+61400111222' } });
  });
});

describe('scoreLead (the Likelihood column: a fixed rule, never a model)', () => {
  const base = { stage: 'new' as const, temp: null, assigneeName: null, contactId: null, at: ago(1) };

  it('stage is the base; temperature, an owner and a known person move it; and it says why', () => {
    expect(scoreLead(base, now)).toEqual({ score: 40, why: ['New'] });
    expect(scoreLead({ ...base, stage: 'qualified', temp: 'warm', assigneeName: 'Sarah', contactId: 'c1' }, now)).toEqual({
      score: 90,
      why: ['Qualified', 'warm', 'has an agent', 'a known contact'],
    });
    expect(scoreLead({ ...base, temp: 'cold' }, now)!.score).toBe(25);
  });

  it('age pulls it down, it stays within 1–99, and a closed row has none', () => {
    expect(scoreLead({ ...base, at: ago(20) }, now)!.score).toBe(30);
    expect(scoreLead({ ...base, at: ago(40), temp: 'cold' }, now)!.score).toBe(5);
    expect(scoreLead({ ...base, stage: 'qualified', temp: 'hot', assigneeName: 'S', contactId: 'c' }, now)!.score).toBe(99);
    expect(scoreLead({ ...base, stage: 'closed' }, now)).toBeNull();
  });

  it('every board row carries it, and More filters keeps the likely ones', () => {
    const rows = toBoardRows({ ...none, leads: [lead({ status: 'qualified', assigneeName: 'Sarah' }), lead({ id: 'x3' })], appointments: [meeting({ endsAt: ago(1), startsAt: ago(1) })] }, now);
    expect(Object.fromEntries(rows.map((r) => [r.ref, r.score]))).toEqual({ [`lead:${lead().id}`]: 85, "lead:x3": 45, "meeting:a1": null });
    expect(filterLeadBoard(rows, { minScore: 80 }, now).matching).toBe(1);
    expect(filterLeadBoard(rows, { q: `#LD-${rows.find((r) => r.ref === "lead:x3")!.shortId}` }, now).matching).toBe(1);
  });
});

describe('filterLeadBoard', () => {
  const rows = toBoardRows({ leads: [lead(), lead({ id: 'x2', status: 'qualified', createdAt: ago(10), assigneeName: 'John Smith' })], emails: [email()], texts: [text()], calls: [call()], appointments: [], social: [social()] }, now);

  it('filters by stage, source, temperature, agent, date and words (the #id too)', () => {
    expect(filterLeadBoard(rows, { stage: 'qualified' }, now).matching).toBe(1);
    expect(filterLeadBoard(rows, { source: 'sms' }, now).rows.map((r) => r.source)).toEqual(['sms']);
    expect(filterLeadBoard(rows, { temp: 'hot' }, now).rows.map((r) => r.name)).toEqual(['David Thorne']);
    expect(filterLeadBoard(rows, { agent: 'John Smith' }, now).matching).toBe(1);
    expect(filterLeadBoard(rows, { since: '7d' }, now).matching).toBe(5);
    expect(filterLeadBoard(rows, { q: 'elwood' }, now).rows.map((r) => r.source)).toEqual(['social']);
    const tag = rows.find((r) => r.source === 'email')!.shortId;
    expect(filterLeadBoard(rows, { q: `#${tag}` }, now).rows[0]!.source).toBe('email');
  });

  it('counts the whole board, not the filtered page', () => {
    const b = filterLeadBoard(rows, { source: 'sms' }, now);
    expect(b.counts).toEqual({ total: 6, week: 5, new: 5, unassigned: 3, qualified: 1, hot: 1, closed: 0 });
    expect(b.agents).toEqual(['John Smith', 'Mark Son']);
  });

  it('pages 25 at a time and clamps a page past the end', () => {
    const many = toBoardRows({ ...none, leads: Array.from({ length: 30 }, (_, i) => lead({ id: `id-${i}`, createdAt: ago(i / 10) })) }, now);
    expect(filterLeadBoard(many, {}, now).rows).toHaveLength(BOARD_PAGE_SIZE);
    const last = filterLeadBoard(many, { page: 9 }, now);
    expect(last).toMatchObject({ page: 2, pages: 2 });
    expect(last.rows).toHaveLength(5);
  });
});

describe('listLeadBoard', () => {
  it('a source this person may not read is absent, not an error — and nothing is read for nobody', async () => {
    const db = new Proxy({}, { get: () => { throw new Error('the database was touched'); } }) as unknown as Db;
    const board = await listLeadBoard(db, { userId: 'u-none' }, {}, now);
    expect(board.matching).toBe(0);
    expect(board.counts.total).toBe(0);
  });
});
