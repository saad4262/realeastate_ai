import { sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '@repo/db';
import { getContact, type ContactView } from '../contacts/get-contact';
import { scoreLead } from '../leads/board';
import { listAgencyLeads, type LeadRow } from '../leads/list-leads';
import { stripQuotedReply } from '../mail/body';
import { getMailThread, listMailThreads, markThreadRead, type MailThreadRow, type MailThreadView } from '../mail/threads';
import { can, isAgencyAdminRole, type Actor } from '../permissions';
import { getSmsConversation, listSmsConversations, type SmsConversationRow } from '../phone/sms';
import { getSocialConversation, listSocialConversations, markSocialRead, type ReplyMode, type SocialConversationRow } from '../social/replies';

/**
 * The Communication Centre (ADR 0135): every channel's conversations in one list, each read by its channel's own
 * scoped reader — email threads, text conversations, the agency's Facebook and Instagram senders — so a person sees
 * exactly what their inbox, texts and social inbox already show them. Replies go back through each channel's own send.
 */

export const COMMS_CHANNELS = ['email', 'sms', 'whatsapp', 'instagram', 'facebook', 'tiktok', 'x'] as const;
export type CommsChannel = (typeof COMMS_CHANNELS)[number];
/** What the platform receives and answers today. The rest are drawn "Not connected". */
export const LIVE_CHANNELS = ['email', 'sms', 'instagram', 'facebook'] as const satisfies readonly CommsChannel[];
export type LiveChannel = (typeof LIVE_CHANNELS)[number];
export const COMMS_CHANNEL_LABELS: Record<CommsChannel, string> = {
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  x: 'X (Twitter)',
};

/** Unread this long without a reply counts as waiting (the "> 15m" card). */
export const WAITING_MS = 15 * 60 * 1000;

export type ConvoRow = {
  /** `email:<thread>`, `sms:<number>:<counterpart>` or `social:<sender>`: the conversation's address in the URL. */
  key: string;
  channel: LiveChannel;
  name: string;
  preview: string;
  lastFromUs: boolean;
  at: Date;
  /** Their last message, while it is unanswered. */
  waitingSince: Date | null;
  unread: boolean;
  contactId: string | null;
  assigneeName: string | null;
  /** What it is about, where the record says: Enquiry, Inspection, Offer, Appraisal, Comment. */
  tag: string | null;
  /** Hot: a person marked them Very likely, or the AI read their open lead as urgent (`hotByAi`). */
  hot: boolean;
  hotByAi: boolean;
  /** "Assigned to me": the lead's or contact's agent is this person; a text, when it is their number. */
  mine: boolean;
  /** Email with no lead: mail to the agency's own address (the inbox's "Agency mailbox"). */
  general: boolean;
};

/** What the people on the page hold, read once for every row. */
export type PersonFacts = { assigneeName: string | null; assigneeId?: string | null; likelihood: string | null; urgentLead: boolean };

export type CommsSources = {
  emails: MailThreadRow[];
  texts: SmsConversationRow[];
  social: SocialConversationRow[];
  people: ReadonlyMap<string, PersonFacts>;
  /** Who is looking, for "Assigned to me". */
  me?: string | null;
};

const LEAD_TAG: Record<string, string> = { enquiry: 'Enquiry', inspection: 'Inspection', offer: 'Offer', appraisal: 'Appraisal' };

const smsKey = (phoneNumberId: string, counterpart: string) => `sms:${phoneNumberId}:${counterpart}`;

/** Every source as one list, newest first. Pure: the tests drive it with plain objects. */
export function toConvoRows(s: CommsSources): ConvoRow[] {
  const hotOf = (contactId: string | null) => {
    const p = contactId ? s.people.get(contactId) : undefined;
    const marked = p?.likelihood === 'very_likely';
    return { hot: marked || Boolean(p?.urgentLead), hotByAi: !marked && Boolean(p?.urgentLead), person: p };
  };
  const me = s.me ?? null;
  const contactMine = (p: PersonFacts | undefined) => Boolean(me && p?.assigneeId === me);
  const rows: ConvoRow[] = [];
  for (const t of s.emails) {
    const h = hotOf(t.contactId);
    rows.push({
      key: `email:${t.id}`,
      channel: 'email',
      name: t.contactName || t.contactEmail,
      preview: t.preview || t.subject,
      lastFromUs: t.lastFromUs,
      at: t.lastMessageAt,
      waitingSince: t.lastFromUs ? null : t.lastMessageAt,
      unread: t.unread,
      contactId: t.contactId,
      assigneeName: t.assigneeName ?? h.person?.assigneeName ?? null,
      tag: t.leadKind ? (LEAD_TAG[t.leadKind] ?? null) : null,
      hot: h.hot,
      hotByAi: h.hotByAi,
      // The inbox's rule: the lead's agent; with no lead, the contact's.
      mine: Boolean(me) && (t.leadId ? t.assignedTo === me : contactMine(h.person)),
      general: !t.leadId,
    });
  }
  for (const t of s.texts) {
    const h = hotOf(t.contactId);
    rows.push({
      key: smsKey(t.phoneNumberId, t.counterpart),
      channel: 'sms',
      name: t.contactName || t.display,
      preview: t.lastBody,
      lastFromUs: t.lastDirection === 'out',
      at: t.lastAt,
      waitingSince: t.lastDirection === 'in' ? t.lastAt : null,
      unread: t.unread,
      contactId: t.contactId,
      // A text belongs to the agent whose number it is.
      assigneeName: t.agentName,
      tag: null,
      hot: h.hot,
      hotByAi: h.hotByAi,
      mine: Boolean(me) && t.agentId === me,
      general: false,
    });
  }
  for (const m of s.social) {
    const h = hotOf(m.contactId);
    rows.push({
      key: `social:${m.identityId}`,
      channel: m.platform,
      name: m.contactName || m.senderName || (m.platform === 'facebook' ? 'Facebook user' : 'Instagram user'),
      preview: m.preview,
      lastFromUs: m.lastFromUs,
      at: m.lastAt,
      waitingSince: m.lastFromUs ? null : m.lastInAt,
      unread: m.unread,
      contactId: m.contactId,
      assigneeName: h.person?.assigneeName ?? null,
      tag: m.kind === 'comment' ? 'Comment' : null,
      hot: h.hot,
      hotByAi: h.hotByAi,
      mine: contactMine(h.person),
      general: false,
    });
  }
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key));
}

export type CommsStats = {
  conversations: number;
  today: number;
  unread: number;
  waiting: number;
  unassigned: number;
  unassignedUnread: number;
  priority: number;
};

const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The four cards, over every loaded row (not the filtered list). Pure. */
export function commsStats(rows: readonly ConvoRow[], now: Date): CommsStats {
  const today = SYDNEY_DAY.format(now);
  const unassigned = rows.filter((r) => !r.assigneeName);
  return {
    conversations: rows.length,
    today: rows.filter((r) => SYDNEY_DAY.format(r.at) === today).length,
    unread: rows.filter((r) => r.unread).length,
    waiting: rows.filter((r) => r.unread && r.waitingSince && now.getTime() - r.waitingSince.getTime() > WAITING_MS).length,
    unassigned: unassigned.length,
    unassignedUnread: unassigned.filter((r) => r.unread).length,
    priority: rows.filter((r) => r.hot).length,
  };
}

export type ChannelState = { channel: CommsChannel; label: string; connected: boolean; unread: number };

/** The channel list: live channels this person can see, with their unread; the rest not connected. Pure. */
export function channelStates(rows: readonly ConvoRow[], connected: ReadonlySet<CommsChannel>): ChannelState[] {
  return COMMS_CHANNELS.map((channel) => ({
    channel,
    label: COMMS_CHANNEL_LABELS[channel],
    connected: connected.has(channel),
    unread: rows.filter((r) => r.channel === channel && r.unread).length,
  }));
}

/** The inbox's folders, now over every channel: Unread, Assigned to me, Offers, Agency mailbox. */
export const COMMS_FOLDERS = ['unread', 'mine', 'offers', 'general'] as const;
export type CommsFolder = (typeof COMMS_FOLDERS)[number];
export const COMMS_FOLDER_LABELS: Record<CommsFolder, string> = { unread: 'Unread', mine: 'Assigned to me', offers: 'Offers', general: 'Agency mailbox' };

const inFolder = (r: ConvoRow, f: CommsFolder | null | undefined) =>
  !f || (f === 'unread' ? r.unread : f === 'mine' ? r.mine : f === 'offers' ? r.tag === 'Offer' : r.general);

/** Search in memory over the loaded rows: name and last message. */
export function filterConvos(rows: readonly ConvoRow[], f: { channel?: CommsChannel | null; q?: string | null; folder?: CommsFolder | null }): ConvoRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) => (!f.channel || r.channel === f.channel) && inFolder(r, f.folder) && (!q || r.name.toLowerCase().includes(q) || r.preview.toLowerCase().includes(q)));
}

export type CommsCentre = {
  rows: ConvoRow[];
  stats: CommsStats;
  channels: ChannelState[];
  /** Senders on the agency's Pages are owners' and admins' only: an agent's list says so rather than showing none. */
  socialVisible: boolean;
  /** The folders this person may open, as the inbox decided them: Offers and Agency mailbox are can()'s. */
  folders: CommsFolder[];
  /** Sources that failed to load this time ("Facebook & Instagram"); the others are still listed. */
  failed: string[];
};

/**
 * The whole list for this person. Each source only when can() lets them read it; three readers in parallel (one
 * statement each, up to 100 rows), then one statement for the people on them and what is connected.
 */
export async function listCommunication(db: Db, actor: Actor, now = new Date()): Promise<CommsCentre> {
  if (!actor.agencyId || !actor.membershipRole) return { rows: [], stats: commsStats([], now), channels: channelStates([], new Set()), socialVisible: false, folders: ['unread', 'mine'], failed: [] };
  const agencyId = actor.agencyId;
  const mayMail = can(actor, 'mail:read', { type: 'mail_thread', agencyId });
  const maySocial = can(actor, 'social:read', { type: 'social', agencyId });
  // Each source on its own: one failing (a missing table, a timeout) leaves the others listed, with a notice.
  const failed: string[] = [];
  const settled = <T>(r: PromiseSettledResult<T>, label: string, empty: T): T => {
    if (r.status === 'fulfilled') return r.value;
    console.error(`[comms] ${label} could not be loaded:`, r.reason instanceof Error ? r.reason.message : String(r.reason));
    failed.push(label);
    return empty;
  };
  const [mailR, textsR, socialR] = await Promise.allSettled([
    mayMail ? listMailThreads(db, actor, { limit: 100 }) : Promise.resolve(null),
    listSmsConversations(db, actor, 100),
    maySocial ? listSocialConversations(db, actor, 100) : Promise.resolve([] as SocialConversationRow[]),
  ]);
  const mailPage = settled(mailR, 'Email', null);
  const texts = settled(textsR, 'Texts', [] as SmsConversationRow[]);
  const social = settled(socialR, 'Facebook & Instagram', [] as SocialConversationRow[]);
  const mail: MailThreadRow[] = mailPage?.rows ?? [];
  const contactIds = [...new Set([...mail, ...texts, ...social].map((r) => r.contactId).filter((x): x is string => Boolean(x)))];
  const facts = await peopleAndConnections(db, actor, contactIds).catch((err: unknown) => {
    console.error('[comms] client details could not be loaded:', err instanceof Error ? err.message : String(err));
    failed.push('Client details');
    return { hasNumber: false, facebook: false, instagram: false, people: new Map<string, PersonFacts>() };
  });
  const rows = toConvoRows({ emails: mail, texts, social, people: facts.people, me: actor.userId });
  const connected = new Set<CommsChannel>(mayMail ? ['email'] : []);
  if (facts.hasNumber || texts.length) connected.add('sms');
  if (maySocial && facts.facebook) connected.add('facebook');
  if (maySocial && facts.instagram) connected.add('instagram');
  const folders: CommsFolder[] = ['unread', 'mine'];
  if (mailPage?.folders.offers) folders.push('offers');
  if (mailPage?.folders.general) folders.push('general');
  return { rows, stats: commsStats(rows, now), channels: channelStates(rows, connected), socialVisible: maySocial, folders, failed };
}

async function peopleAndConnections(db: DbOrTx, actor: Actor, contactIds: string[]) {
  const agencyId = actor.agencyId!;
  const everyNumber = isAgencyAdminRole(actor.membershipRole) && can(actor, 'sms:read', { type: 'sms', agencyId });
  // The AI's urgency counts only on leads this person may see: an agent's own, everyone's for those who read all.
  const readAll = can(actor, 'lead:read_all', { type: 'lead', agencyId });
  const ids = contactIds.length ? sql.join(contactIds.map((id) => sql`${id}::uuid`), sql`, `) : null;
  const [row] = await db.execute<{ has_number: boolean; facebook: boolean; instagram: boolean; people: { id: string; likelihood: string | null; assignee: string | null; assignee_id: string | null; urgent: boolean }[] | null }>(sql`
    select
      exists (select 1 from phone_number pn where pn.agency_id = ${agencyId} and pn.status = 'active'${everyNumber ? sql`` : sql` and pn.user_id = ${actor.userId}`}) as has_number,
      exists (select 1 from social_page p where p.agency_id = ${agencyId} and p.owner_user_id is null and p.platform = 'facebook') as facebook,
      exists (select 1 from social_page p where p.agency_id = ${agencyId} and p.owner_user_id is null and p.platform = 'instagram') as instagram,
      ${ids
        ? sql`(select json_agg(json_build_object(
            'id', c.id, 'likelihood', to_jsonb(c) ->> 'likelihood', 'assignee', coalesce(u.name, u.email), 'assignee_id', c.assigned_to,
            'urgent', exists (select 1 from lead l where l.contact_id = c.id and l.status <> 'closed' and l.ai_urgency = 'high'${readAll ? sql`` : sql` and l.assigned_to = ${actor.userId}`})
          )) from contact c left join "user" u on u.id = c.assigned_to where c.agency_id = ${agencyId} and c.id in (${ids}))`
        : sql`null`} as people`);
  const people = new Map<string, PersonFacts>();
  for (const p of row?.people ?? []) people.set(p.id, { assigneeName: p.assignee, assigneeId: p.assignee_id, likelihood: p.likelihood, urgentLead: Boolean(p.urgent) });
  return { hasNumber: Boolean(row?.has_number), facebook: Boolean(row?.facebook), instagram: Boolean(row?.instagram), people };
}

// ── One conversation ───────────────────────────────────────────────────────

export type ConvoMessage = {
  id: string;
  direction: 'in' | 'out';
  text: string;
  at: Date;
  byName: string | null;
  failed: string | null;
  /** A line under it: how it went ("Sent from their Gmail"), where it came from, what the AI read it as. */
  note: string | null;
};

export type ConvoView = {
  key: string;
  channel: LiveChannel;
  name: string;
  /** Under the name: the email's subject, the number, the Page. */
  detail: string;
  contactId: string | null;
  messages: ConvoMessage[];
  /** How a reply goes now, decided by each channel's own rules and can(); the actions ask again. */
  reply: ReplyMode;
  /** Email: the thread, for the reply and the AI draft. SMS: the number to text. */
  threadId: string | null;
  to: string | null;
  /** Email: the whole thread as the inbox reads it — the lead's controls, the original formatting, files, retry. */
  mail: MailThreadView | null;
  /** Facebook/Instagram: what the AI read their newest message as (a label only). */
  intent: string | null;
};

export type ConvoKey = { channel: 'email'; threadId: string } | { channel: 'sms'; phoneNumberId: string; counterpart: string } | { channel: 'social'; identityId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A key from the URL, or null when it is not one. Pure. */
export function parseConvoKey(raw: string | null | undefined): ConvoKey | null {
  const [kind, a, ...rest] = (raw ?? '').split(':');
  if (kind === 'email' && a && UUID.test(a) && !rest.length) return { channel: 'email', threadId: a };
  if (kind === 'social' && a && UUID.test(a) && !rest.length) return { channel: 'social', identityId: a };
  const counterpart = rest.join(':');
  if (kind === 'sms' && a && UUID.test(a) && /^\+?\d{6,15}$/.test(counterpart)) return { channel: 'sms', phoneNumberId: a, counterpart };
  return null;
}

/** One conversation, oldest first, marked read for this person — through its channel's own reader and checks. */
export async function getConversation(db: Db, actor: Actor, key: ConvoKey, now = new Date()): Promise<ConvoView> {
  if (key.channel === 'email') {
    const t = await getMailThread(db, actor, key.threadId);
    await markThreadRead(db, actor, t.id);
    return {
      key: `email:${t.id}`,
      channel: 'email',
      name: t.contactName || t.contactEmail,
      detail: t.subject,
      contactId: t.contactId,
      messages: emailMessages(t),
      reply: t.maySend ? { ok: true, kind: 'dm' } : { ok: false, why: 'You can read this conversation, but replying is up to whoever it is assigned to.' },
      threadId: t.id,
      to: t.contactEmail,
      mail: t,
      intent: null,
    };
  }
  if (key.channel === 'sms') {
    const c = await getSmsConversation(db, actor, key.phoneNumberId, key.counterpart);
    const reply: ReplyMode = c.optedOut
      ? { ok: false, why: 'This number replied STOP, so the agency may not text it.' }
      : c.canSend
        ? { ok: true, kind: 'dm' }
        : { ok: false, why: `Texts go from ${c.agentName}’s number; only they can answer here.` };
    return {
      key: smsKey(c.phoneNumberId, c.counterpart),
      channel: 'sms',
      name: c.contact?.name ?? c.display,
      detail: `${c.display} · to ${c.agentName} (${c.numberDisplay})`,
      contactId: c.contact?.id ?? null,
      messages: c.messages.map((m) => ({
        id: m.id,
        direction: m.direction,
        text: m.body,
        at: m.at,
        byName: m.kind === 'missed_call_text' ? 'Automatic missed-call text' : m.byName,
        failed: m.status === 'failed' || m.status === 'undelivered' ? (m.error ?? 'Not delivered') : null,
        note: null,
      })),
      reply,
      threadId: null,
      to: c.counterpart,
      mail: null,
      intent: null,
    };
  }
  const s = await getSocialConversation(db, actor, key.identityId, now);
  return {
    key: `social:${s.identityId}`,
    channel: s.platform,
    name: s.contact?.name ?? s.senderName ?? (s.platform === 'facebook' ? 'Facebook user' : 'Instagram user'),
    detail: `${s.platform === 'facebook' ? 'Facebook' : 'Instagram'} · ${s.pageName}`,
    contactId: s.contact?.id ?? null,
    messages: s.messages.map((m) => ({ id: m.id, direction: m.direction, text: m.kind === 'comment' && m.direction === 'in' ? `Comment: ${m.text}` : m.text, at: m.at, byName: m.byName, failed: m.status === 'failed' ? (m.error ?? 'Not sent') : null, note: m.intent && m.intent !== 'other' ? `AI read this as ${m.intent}` : null })),
    reply: s.reply,
    threadId: null,
    to: null,
    mail: null,
    intent: s.intent,
  };
}

/**
 * An email thread as bubbles: the form message first (the lead's own words open the conversation), then each email —
 * theirs with the quoted history cut, ours as written. Pure.
 */
export function emailMessages(t: Pick<MailThreadView, 'lead' | 'messages'>): ConvoMessage[] {
  const out: ConvoMessage[] = [];
  if (t.lead?.message) {
    out.push({ id: `lead:${t.lead.id}`, direction: 'in', text: t.lead.message, at: t.lead.createdAt, byName: null, failed: null, note: `via the ${t.lead.kind === 'offer' ? 'offer' : 'enquiry'} form` });
  }
  for (const m of t.messages) {
    const us = m.direction === 'out';
    out.push({
      id: m.id,
      direction: m.direction,
      text: us ? m.text : stripQuotedReply(m.text) || m.text,
      at: m.createdAt,
      byName: us ? m.authorName : null,
      failed: m.status === 'failed' ? (m.error ?? 'Not delivered') : null,
      note: us ? (m.status === 'queued' ? 'Sending…' : m.channel === 'email' ? 'replied by email' : m.sentVia) : m.channel === 'website' ? 'sent from the website' : m.error,
    });
  }
  return out;
}

// ── The client panel ───────────────────────────────────────────────────────

export type ClientCard = {
  contact: ContactView;
  /** Their newest open lead this person may see — the interested property and the AI's reading of it. */
  lead: Pick<LeadRow, 'id' | 'kind' | 'status' | 'address' | 'listingId' | 'ai'> | null;
  listing: { priceDisplay: string | null; bedrooms: number | null; bathrooms: number | null; photoKey: string | null } | null;
  /** `scoreLead` (ADR 0134): a fixed rule, never a model. Null without an open lead. */
  score: { score: number; why: string[] } | null;
};

/** The contact's own profile data, their newest open lead and its listing. Null when they are not a contact (yet). */
export async function getClientCard(db: Db, actor: Actor, contactId: string, now = new Date()): Promise<ClientCard | null> {
  const view = await getContact(db, actor, contactId);
  if ('mergedInto' in view) return null;
  const leads = await listAgencyLeads(db, actor, { contactId: view.id, limit: 10 }).catch(() => null);
  const open = leads?.rows.find((l) => l.status !== 'closed') ?? null;
  let listing: ClientCard['listing'] = null;
  if (open?.listingId) {
    const [l] = await db.execute<{ price_display: string | null; bedrooms: number | null; bathrooms: string | null; photo: string | null }>(sql`
      select l.price_display, l.bedrooms, l.bathrooms,
        (select m.storage_key from media m where m.listing_id = l.id and m.kind = 'photo' order by m.is_main desc, m.sort_order asc, m.created_at asc limit 1) as photo
      from listing l where l.id = ${open.listingId} and l.agency_id = ${view.ref.agencyId} limit 1`);
    if (l) listing = { priceDisplay: l.price_display, bedrooms: l.bedrooms, bathrooms: l.bathrooms == null ? null : Number(l.bathrooms), photoKey: l.photo };
  }
  const STAGE = { new: 'new', contacted: 'contacted', qualified: 'qualified', nurture: 'active', closed: 'closed' } as const;
  const score = open
    ? scoreLead({ stage: STAGE[open.status], temp: open.ai?.urgency === 'high' ? 'hot' : open.ai?.urgency === 'normal' ? 'warm' : null, assigneeName: open.assigneeName, contactId: view.id, at: open.createdAt }, now)
    : null;
  return { contact: view, lead: open ? { id: open.id, kind: open.kind, status: open.status, address: open.address, listingId: open.listingId, ai: open.ai } : null, listing, score };
}

// ── Mark all read ──────────────────────────────────────────────────────────

/**
 * "Mark all read" over what this person's list holds: the three read tables, one statement each, only for rows their
 * own readers returned — nothing they cannot see is touched.
 */
export async function markAllConversationsRead(db: Db, actor: Actor): Promise<number> {
  const { rows } = await listCommunication(db, actor);
  const unread = rows.filter((r) => r.unread);
  const threads = unread.filter((r) => r.channel === 'email').map((r) => r.key.slice('email:'.length));
  const texts = unread.filter((r) => r.channel === 'sms').map((r) => parseConvoKey(r.key)).filter((k): k is Extract<ConvoKey, { channel: 'sms' }> => k?.channel === 'sms');
  const senders = unread.filter((r) => r.key.startsWith('social:')).map((r) => r.key.slice('social:'.length));
  const agencyId = actor.agencyId!;
  if (threads.length) {
    await db.execute(sql`
      insert into mail_read (thread_id, user_id, last_read_at)
      select t.id, ${actor.userId}, clock_timestamp() from mail_thread t where t.agency_id = ${agencyId} and t.id in (${sql.join(threads.map((id) => sql`${id}::uuid`), sql`, `)})
      on conflict (thread_id, user_id) do update set last_read_at = clock_timestamp()`);
  }
  if (texts.length) {
    await db.execute(sql`
      insert into sms_read (phone_number_id, counterpart, user_id, agency_id)
      select pn.id, v.counterpart, ${actor.userId}, ${agencyId}
      from (values ${sql.join(texts.map((k) => sql`(${k.phoneNumberId}::uuid, ${k.counterpart})`), sql`, `)}) as v(phone_number_id, counterpart)
      join phone_number pn on pn.id = v.phone_number_id and pn.agency_id = ${agencyId}
      on conflict (phone_number_id, counterpart, user_id) do update set last_read_at = now()`);
  }
  if (senders.length) await markSocialRead(db, actor, senders);
  return unread.length;
}
