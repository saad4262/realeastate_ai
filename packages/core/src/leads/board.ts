import type { Db } from '@repo/db';
import { listAppointments, type AppointmentView } from '../appointments/appointments';
import { listMailThreads, type MailThreadRow } from '../mail/threads';
import type { Actor } from '../permissions';
import { listMissedCalls, type MissedCallRow } from '../phone/missed-calls';
import { listSmsConversations, type SmsConversationRow } from '../phone/sms';
import { listSocialMessages, type SocialMessageRow } from '../social/inbox';
import { listAgencyLeads, type LeadRow } from './list-leads';

/**
 * The leads board (ADR 0134): every inbound thing as one row — enquiries, inspections, appraisals, offers, auction
 * leads, email, texts, missed calls, appointments and social messages — read through each source's own scoped reader,
 * so an agent's board holds exactly what their inbox, texts, calls and calendar already show them.
 */

export const BOARD_SOURCES = ['enquiry', 'inspection', 'appraisal', 'offer', 'auction', 'email', 'sms', 'call', 'meeting', 'social'] as const;
export type BoardSource = (typeof BOARD_SOURCES)[number];

export const BOARD_SOURCE_LABELS: Record<BoardSource, string> = {
  enquiry: 'Enquiry',
  inspection: 'Inspection',
  appraisal: 'Appraisal',
  offer: 'Offer',
  auction: 'Auction',
  email: 'Email',
  sms: 'SMS',
  call: 'Phone call',
  meeting: 'Meeting',
  social: 'Social',
};

/**
 * The design's stages. A lead closed as Converted or Lost shows as that (migration 0126); Closed is what is left — a lead
 * closed before outcomes were kept, or with none chosen, and a meeting that is over. The board shows its pill only when
 * such rows exist.
 */
export const BOARD_STAGES = ['new', 'contacted', 'qualified', 'active', 'converted', 'lost', 'closed'] as const;
export type BoardStage = (typeof BOARD_STAGES)[number];
export const BOARD_STAGE_LABELS: Record<BoardStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  active: 'Active',
  converted: 'Converted',
  lost: 'Lost',
  closed: 'Closed',
};
/** Ended: no likelihood is drawn for these. */
const ENDED: ReadonlySet<BoardStage> = new Set(['converted', 'lost', 'closed']);

export const BOARD_TEMPS = ['hot', 'warm', 'cold'] as const;
export type BoardTemp = (typeof BOARD_TEMPS)[number];

export const BOARD_ROLES = ['buyer', 'seller', 'investor', 'landlord', 'renter'] as const;
export type BoardRole = (typeof BOARD_ROLES)[number];

const DAY_MS = 86_400_000;

export const BOARD_SINCE = ['today', '7d', '30d'] as const;
export type BoardSince = (typeof BOARD_SINCE)[number];

/** Where a row lives when it has no contact to open yet. The screen turns it into a link. */
export type BoardHome =
  | { type: 'thread'; id: string }
  | { type: 'texts'; phoneNumberId: string; counterpart: string }
  | { type: 'call'; id: string }
  | { type: 'appointment'; id: string }
  | { type: 'social'; id: string }
  | { type: 'lead'; id: string };

export type BoardRow = {
  /** `<source>:<id>`, unique across the board. */
  ref: string;
  /** Six characters of the record's id, for the "#…" tag and search. */
  shortId: string;
  source: BoardSource;
  /** The channel it came in on, as the Source column says it: Website, Email, SMS, Facebook… */
  channel: string;
  name: string;
  phone: string | null;
  email: string | null;
  contactId: string | null;
  role: BoardRole | null;
  /** Only where something stored says it (ADR 0134); `tempByAi` when that something is a model. */
  temp: BoardTemp | null;
  tempByAi: boolean;
  property: string | null;
  /** The line under the property: their words, the subject, the time booked. */
  detail: string | null;
  /** Dollars, on an offer: the figure they typed, never computed (#4). */
  offerAmount: number | null;
  auctionAt: Date | null;
  stage: BoardStage;
  assigneeName: string | null;
  at: Date;
  home: BoardHome;
  /** The Likelihood column: 0–100 from `scoreLead`, worked out here and never by a model (#4). Null once closed. */
  score: number | null;
};

type Scored = Pick<BoardRow, 'stage' | 'temp' | 'assigneeName' | 'contactId' | 'at'>;
const STAGE_POINTS: Record<BoardStage, number> = { new: 40, contacted: 55, active: 65, qualified: 75, converted: 0, lost: 0, closed: 0 };
const TEMP_POINTS: Record<BoardTemp, number> = { hot: 15, warm: 5, cold: -15 };

/**
 * The lead score (ADR 0134, amended): a fixed rule over what the row already holds, so the same row always scores the
 * same and every point can be named. Stage gives the base; a temperature, an owner and a known person move it; age pulls
 * it down. 1–99, never 0 or 100: it is a ranking, not a promise. A row that has ended (converted, lost, closed) has none.
 */
export function scoreLead(r: Scored, now: Date): { score: number; why: string[] } | null {
  if (ENDED.has(r.stage)) return null;
  const why = [BOARD_STAGE_LABELS[r.stage]];
  let n = STAGE_POINTS[r.stage];
  if (r.temp) {
    n += TEMP_POINTS[r.temp];
    why.push(r.temp === 'hot' ? 'hot' : r.temp === 'warm' ? 'warm' : 'cold');
  }
  if (r.assigneeName) {
    n += 5;
    why.push('has an agent');
  }
  if (r.contactId) {
    n += 5;
    why.push('a known contact');
  }
  const days = (now.getTime() - r.at.getTime()) / DAY_MS;
  if (days > 30) {
    n -= 20;
    why.push('over 30 days old');
  } else if (days > 14) {
    n -= 10;
    why.push('over 14 days old');
  }
  return { score: Math.min(99, Math.max(1, Math.round(n))), why };
}

export type BoardSources = {
  leads: LeadRow[];
  emails: MailThreadRow[];
  texts: SmsConversationRow[];
  calls: MissedCallRow[];
  appointments: AppointmentView[];
  social: SocialMessageRow[];
};

const shortId = (id: string) => id.replace(/-/g, '').slice(-6).toUpperCase();
const clip = (s: string | null | undefined, n = 140) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `${t.slice(0, n - 1)}…` : t) : null;
};

const LEAD_STAGE: Record<LeadRow['status'], BoardStage> = { new: 'new', contacted: 'contacted', qualified: 'qualified', nurture: 'active', closed: 'closed' };
const INTENT_ROLE: Record<string, BoardRole> = { buyer: 'buyer', seller: 'seller', landlord: 'landlord', tenant: 'renter', investor: 'investor' };
const SOCIAL_ROLE: Record<string, BoardRole> = { buying: 'buyer', selling: 'seller', renting: 'renter' };
const LEAD_CHANNEL: Record<string, string> = { website: 'Website', manual: 'Added by agent', portal: 'Portal', import: 'Import' };

function leadRole(r: LeadRow): BoardRole | null {
  const byAi = r.ai ? INTENT_ROLE[r.ai.intent] : undefined;
  if (byAi) return byAi;
  // What the kind itself says: an appraisal is asked for by an owner, an offer made by a buyer.
  if (r.kind === 'appraisal') return 'seller';
  if (r.kind === 'offer') return 'buyer';
  return null;
}

/** Every source's rows as board rows. Pure: the tests drive it with plain objects. */
export function toBoardRows(s: BoardSources, now: Date): BoardRow[] {
  const rows: Omit<BoardRow, 'score'>[] = [];

  for (const r of s.leads) {
    const auction = r.auctionAt !== null && (r.kind === 'enquiry' || r.kind === 'inspection');
    rows.push({
      ref: `lead:${r.id}`,
      shortId: shortId(r.id),
      source: auction ? 'auction' : r.kind,
      channel: LEAD_CHANNEL[r.source] ?? 'Website',
      name: r.name,
      phone: r.phone,
      email: r.email,
      contactId: r.contactId,
      role: leadRole(r),
      temp: r.ai?.urgency === 'high' ? 'hot' : r.ai?.urgency === 'normal' ? 'warm' : null,
      tempByAi: Boolean(r.ai?.urgency),
      property: r.address,
      detail: clip(r.message),
      offerAmount: r.offerAmount,
      auctionAt: auction ? r.auctionAt : null,
      stage: r.outcome ?? LEAD_STAGE[r.status],
      assigneeName: r.assigneeName,
      at: r.createdAt,
      home: r.threadId ? { type: 'thread', id: r.threadId } : { type: 'lead', id: r.id },
    });
  }

  for (const t of s.emails) {
    rows.push({
      ref: `email:${t.id}`,
      shortId: shortId(t.id),
      source: 'email',
      channel: 'Email',
      name: t.contactName || t.contactEmail,
      phone: null,
      email: t.contactEmail,
      contactId: t.contactId,
      role: null,
      temp: null,
      tempByAi: false,
      property: null,
      detail: clip(t.subject ? `${t.subject} — ${t.preview}` : t.preview),
      offerAmount: null,
      auctionAt: null,
      stage: t.lastFromUs ? 'contacted' : 'new',
      assigneeName: t.assigneeName,
      at: t.lastMessageAt,
      home: { type: 'thread', id: t.id },
    });
  }

  for (const c of s.texts) {
    rows.push({
      ref: `sms:${c.phoneNumberId}:${c.counterpart}`,
      shortId: shortId(c.counterpart.replace(/\D/g, '').padStart(6, '0')),
      source: 'sms',
      channel: 'SMS',
      name: c.contactName || c.display,
      phone: c.display,
      email: null,
      contactId: c.contactId,
      role: null,
      temp: null,
      tempByAi: false,
      property: null,
      detail: clip(c.lastBody),
      offerAmount: null,
      auctionAt: null,
      stage: c.lastDirection === 'out' ? 'contacted' : 'new',
      assigneeName: c.agentName,
      at: c.lastAt,
      home: { type: 'texts', phoneNumberId: c.phoneNumberId, counterpart: c.counterpart },
    });
  }

  for (const c of s.calls) {
    rows.push({
      ref: `call:${c.id}`,
      shortId: shortId(c.id),
      source: 'call',
      channel: 'Phone call',
      name: c.contactName || c.display,
      phone: c.display,
      email: null,
      contactId: c.contactId,
      role: null,
      temp: c.aiPriority === 'high' ? 'hot' : c.aiPriority === 'medium' ? 'warm' : c.aiPriority === 'low' ? 'cold' : null,
      tempByAi: Boolean(c.aiPriority),
      property: null,
      detail: c.replied ? 'Missed call · they texted back' : c.textStatus ? 'Missed call · text sent' : 'Missed call',
      offerAmount: null,
      auctionAt: null,
      stage: c.handledAt || c.replied ? 'contacted' : 'new',
      assigneeName: c.agentName,
      at: c.at,
      home: { type: 'call', id: c.id },
    });
  }

  for (const a of s.appointments) {
    // A team meeting has no client: it is nobody's lead.
    if (a.kind !== 'client' || !a.contactId) continue;
    const ahead = (a.status === 'scheduled' || a.status === 'rescheduled') && a.endsAt.getTime() >= now.getTime();
    rows.push({
      ref: `meeting:${a.id}`,
      shortId: shortId(a.id),
      source: a.type === 'inspection' ? 'inspection' : a.type === 'appraisal' ? 'appraisal' : 'meeting',
      channel: a.type === 'zoom' ? 'Zoom' : a.type === 'phone_call' ? 'Phone call' : 'Meeting',
      name: a.contactName ?? 'Contact',
      phone: null,
      email: null,
      contactId: a.contactId,
      role: a.type === 'appraisal' ? 'seller' : null,
      temp: null,
      tempByAi: false,
      property: a.propertyAddress,
      detail: clip(a.title),
      offerAmount: null,
      auctionAt: null,
      stage: ahead ? 'active' : 'closed',
      assigneeName: a.assignedAgentName,
      at: a.startsAt,
      home: { type: 'appointment', id: a.id },
    });
  }

  for (const m of s.social) {
    rows.push({
      ref: `social:${m.id}`,
      shortId: shortId(m.id),
      source: 'social',
      channel: m.platform === 'instagram' ? 'Instagram' : 'Facebook',
      name: m.contactName || m.senderName || `Someone on ${m.platform === 'instagram' ? 'Instagram' : 'Facebook'}`,
      phone: null,
      email: null,
      contactId: m.contactId,
      role: m.intent ? (SOCIAL_ROLE[m.intent] ?? null) : null,
      temp: null,
      tempByAi: false,
      property: null,
      detail: clip(m.text),
      offerAmount: null,
      auctionAt: null,
      stage: 'new',
      assigneeName: null,
      at: m.sentAt,
      home: { type: 'social', id: m.id },
    });
  }

  return rows
    .map((r) => ({ ...r, score: scoreLead(r, now)?.score ?? null }))
    .sort((a, b) => b.at.getTime() - a.at.getTime() || (a.ref < b.ref ? 1 : -1));
}

export type BoardFilters = {
  stage?: BoardStage;
  source?: BoardSource;
  temp?: BoardTemp;
  role?: BoardRole;
  agent?: string;
  since?: BoardSince;
  /** More filters: a likelihood of at least this (80 or 50 in the menu). */
  minScore?: number;
  q?: string;
  page?: number;
};

/** `closed`: rows ended with no outcome (old leads, meetings that are over) — the board's Closed pill shows only then. */
export type BoardCounts = { total: number; week: number; new: number; unassigned: number; qualified: number; hot: number; closed: number };

export type LeadBoard = {
  rows: BoardRow[];
  /** After the filters, before the page. */
  matching: number;
  page: number;
  pages: number;
  counts: BoardCounts;
  /** The names in the Assigned agent menu: whoever holds a loaded row. */
  agents: string[];
};

export const BOARD_PAGE_SIZE = 25;

function startOfDay(now: Date): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Filters, counts and the page. Pure. */
export function filterLeadBoard(all: BoardRow[], f: BoardFilters, now: Date): LeadBoard {
  const since = f.since === 'today' ? startOfDay(now) : f.since === '7d' ? now.getTime() - 7 * DAY_MS : f.since === '30d' ? now.getTime() - 30 * DAY_MS : null;
  // "#LD-484A43", "LD-484A43" and "484a43" all find the row tagged #LD-484A43.
  const q = f.q?.trim().toLowerCase().replace(/^#/, '').replace(/^ld-/, '') || null;
  const matching = all.filter(
    (r) =>
      (!f.stage || r.stage === f.stage) &&
      (!f.source || r.source === f.source) &&
      (!f.temp || r.temp === f.temp) &&
      (!f.role || r.role === f.role) &&
      (!f.agent || r.assigneeName === f.agent) &&
      (since === null || r.at.getTime() >= since) &&
      (!f.minScore || (r.score ?? 0) >= f.minScore) &&
      (!q || [r.name, r.email, r.phone, r.property, r.detail, r.shortId, r.channel].some((v) => v?.toLowerCase().includes(q))),
  );
  const pages = Math.max(1, Math.ceil(matching.length / BOARD_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(f.page ?? 1)), pages);
  const weekAgo = now.getTime() - 7 * DAY_MS;
  return {
    rows: matching.slice((page - 1) * BOARD_PAGE_SIZE, page * BOARD_PAGE_SIZE),
    matching: matching.length,
    page,
    pages,
    counts: {
      total: all.length,
      week: all.filter((r) => r.at.getTime() >= weekAgo).length,
      new: all.filter((r) => r.stage === 'new').length,
      unassigned: all.filter((r) => r.stage === 'new' && !r.assigneeName).length,
      qualified: all.filter((r) => r.stage === 'qualified').length,
      hot: all.filter((r) => r.temp === 'hot').length,
      closed: all.filter((r) => r.stage === 'closed').length,
    },
    agents: [...new Set(all.map((r) => r.assigneeName).filter((n): n is string => Boolean(n)))].sort((a, b) => a.localeCompare(b)),
  };
}

/** A source this person may not read is absent, like the Offers tab nobody is told about; anything else still throws. */
async function orNone<T>(p: Promise<T>, none: T): Promise<T> {
  try {
    return await p;
  } catch (err) {
    if ((err as { code?: string }).code === 'forbidden') return none;
    throw err;
  }
}

export const BOARD_SOURCE_LIMIT = 100;

/**
 * The board for this person. Seven statements, started together, whatever the data: one per source (two for
 * appointments, upcoming and past). Each reader applies its own can() and scope.
 */
export async function listLeadBoard(db: Db, actor: Actor, f: BoardFilters = {}, now = new Date()): Promise<LeadBoard> {
  const limit = BOARD_SOURCE_LIMIT;
  const [leads, emails, texts, calls, upcoming, past, social] = await Promise.all([
    orNone(listAgencyLeads(db, actor, { limit }).then((p) => p.rows), []),
    orNone(listMailThreads(db, actor, { withoutLead: true, limit }).then((p) => p.rows), []),
    orNone(listSmsConversations(db, actor, limit), []),
    orNone(listMissedCalls(db, actor, { days: 30 }).then((l) => l.rows.slice(0, limit)), []),
    orNone(listAppointments(db, actor, { when: 'upcoming', limit, now }).then((p) => p.rows), []),
    orNone(listAppointments(db, actor, { when: 'past', limit, now }).then((p) => p.rows), []),
    orNone(listSocialMessages(db, actor, { limit }), []),
  ]);
  return filterLeadBoard(toBoardRows({ leads, emails, texts, calls, appointments: [...upcoming, ...past], social }, now), f, now);
}
