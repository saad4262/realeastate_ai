import Link from 'next/link';
import {
  COMMS_CHANNEL_LABELS,
  COMMS_CHANNELS,
  COMMS_FOLDER_LABELS,
  COMMS_FOLDERS,
  filterConvos,
  getClientCard,
  getConversation,
  listCommunication,
  parseConvoKey,
  type ClientCard,
  type CommsChannel,
  type CommsCentre,
  type CommsFolder,
  type ConvoKey,
  type ConvoRow,
  type ConvoView,
} from '@repo/core/comms';
import {
  CLIENT_TYPE_ROLES,
  CONTACT_LIKELIHOOD_LABELS,
  CONTACT_LIKELIHOODS,
  CONTACT_ROLE_LABELS,
  type ContactLikelihood,
} from '@repo/core/contacts';
import { listLeadAssignees, type LeadAssignee, type LeadKind } from '@repo/core/leads';
import {
  agencyMailAddress,
  EMAIL_FRAME_SANDBOX,
  mailConfigFromEnv,
  sandboxedEmailDocument,
  type MailMessageView,
} from '@repo/core/mail';
import { mediaUrl } from '@repo/core/media';
import { can } from '@repo/core/permissions';
import { holderOf, isSkillOn, skillOffMessage } from '@repo/core/skill-switches';
import { getMyPhone, SMS_MAX_LENGTH } from '@repo/core/phone';
import { MAX_REPLY_LENGTH } from '@repo/core/mail/schema';
import { MAX_SOCIAL_REPLY_BYTES } from '@repo/core/social';
import hub from '@/components/live-hub/live-hub.module.css';
import lb from '@/components/leads-board/leads.module.css';
import { surfacePaths, tabPath, type LeadsSurface } from '@/components/leads-board/paths';
import { LeadAssignControl, LeadStatusControl } from '@/components/lead-triage';
import { MailSync, MarkRead, RetrySend } from '@/components/inbox/islands';
import { keysOrNull } from '@/components/phone/phone-setup-screen';
import { NewTextForm } from '@/components/phone/sms-composer';
import { markAllReadAction, setClassificationAction, tieSenderAction } from '@/lib/comms-actions';
import { getConsoleDb } from '@/lib/db';
import { loadActorContext, loadListingActor } from '@/lib/load-actor';
import { requireConsoleAccess } from '@/lib/require-console-access';
import { Composer, type ReplyTarget } from './composer';
import s from './comms.module.css';

/**
 * The Communication Centre (ADR 0135; mocks docs/mocks/communication-centre/): every channel's conversations in one
 * place — channels, the list, the open conversation with its reply box, and the client. What is open, the channel and
 * the search live in the URL (`?ch=`, `?q=`, `?c=`), so Back works and a conversation can be linked; the role and
 * likelihood modal is `?edit=1`. Every read is the channel's own scoped reader in core.
 */

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

const CHANNEL_ICON: Record<CommsChannel, string> = {
  email: 'mail',
  sms: 'sms',
  whatsapp: 'chat',
  instagram: 'photo_camera',
  facebook: 'public',
  tiktok: 'videocam',
  x: 'tag',
};
const TYPE_ICON: Record<(typeof CLIENT_TYPE_ROLES)[number], string> = {
  buyer: 'home',
  seller: 'sell',
  tenant: 'key',
  landlord: 'apartment',
  investor: 'trending_up',
};
const TYPE_LABEL: Record<(typeof CLIENT_TYPE_ROLES)[number], string> = {
  buyer: 'Buyer',
  seller: 'Seller',
  tenant: 'Renter',
  landlord: 'Landlord',
  investor: 'Investor',
};
const LIKELY_WHY: Record<ContactLikelihood, [string, string, string]> = {
  very_likely: ['Ready to inspect, make an offer, or list immediately', 'Now', s.pillBlue!],
  likely: ['Actively comparing options in the next 1–3 months', '1–3 mo', s.pillGreen!],
  moderate: ['Exploring the market within 3–6 months', '3–6 mo', s.pillAmber!],
  low: ['Early browsing or long-term nurture only', '6+ mo', s.pillGrey!],
};

const TIME = new Intl.DateTimeFormat('en-AU', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Australia/Sydney',
});
const DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Sydney',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const SHORT = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Australia/Sydney',
});

function when(d: Date, now: Date): string {
  const day = DAY.format(d);
  if (day === DAY.format(now)) return TIME.format(d);
  if (day === DAY.format(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return SHORT.format(d);
}

function initials(name: string): string {
  const parts = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (
    (parts[0]?.[0] ?? '?') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')
  ).toUpperCase();
}

function Icon({
  name,
  size = 16,
  className = '',
}: {
  name: string;
  size?: 15 | 16 | 17 | 18 | 20;
  className?: string;
}) {
  return (
    <span className={`${hub.i} ${hub[`i${size}`]} ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}

type View = { ch?: CommsChannel; f?: CommsFolder; q?: string; c?: string; edit?: 1; new?: 'sms' };
function href(base: string, v: View): string {
  const qs = new URLSearchParams();
  if (v.ch) qs.set('ch', v.ch);
  if (v.f) qs.set('f', v.f);
  if (v.q) qs.set('q', v.q);
  if (v.new) qs.set('new', v.new);
  if (v.c) qs.set('c', v.c);
  if (v.edit) qs.set('edit', '1');
  const str = qs.toString();
  return str ? `${base}?${str}` : base;
}

export async function CommunicationCentrePage({
  surface,
  searchParams,
}: {
  surface: LeadsSurface;
  searchParams: Promise<Params>;
}) {
  const session = await requireConsoleAccess(surface);
  const sp = await searchParams;
  const base = surface === 'agency' ? '/communication' : '/my-communication';
  const paths = surfacePaths(surface);
  const rawCh = first(sp.ch);
  const ch = (COMMS_CHANNELS as readonly string[]).includes(rawCh ?? '')
    ? (rawCh as CommsChannel)
    : undefined;
  const q = first(sp.q)?.slice(0, 120);
  const rawF = first(sp.f);
  const f = (COMMS_FOLDERS as readonly string[]).includes(rawF ?? '')
    ? (rawF as CommsFolder)
    : undefined;
  const editing = first(sp.edit) === '1';
  const startingText = first(sp.new) === 'sms';
  const formError = first(sp.error)?.slice(0, 300);
  // With listing links: an agent sees the email that came through a listing they are named on (the inbox's scope).
  const actor = (await loadListingActor(session.actor.userId)) ?? session.actor;
  const db = getConsoleDb();
  const now = new Date();

  let centre: CommsCentre | null = null;
  let loadError: string | null = null;
  try {
    centre = await listCommunication(db, actor, now);
  } catch (err) {
    loadError = err instanceof Error ? err.message : 'Could not load conversations';
  }
  const rows = centre
    ? filterConvos(centre.rows, {
        channel: ch ?? null,
        q: q ?? null,
        folder: f && centre.folders.includes(f) ? f : null,
      })
    : [];
  const key: ConvoKey | null = startingText
    ? null
    : (parseConvoKey(first(sp.c)) ?? parseConvoKey(rows[0]?.key));
  const keyStr = key
    ? key.channel === 'email'
      ? `email:${key.threadId}`
      : key.channel === 'sms'
        ? `sms:${key.phoneNumberId}:${key.counterpart}`
        : `social:${key.identityId}`
    : undefined;
  const selectedRow = centre?.rows.find((r) => r.key === keyStr) ?? null;

  // The conversation and its client together when the list already names the contact; otherwise one after the other.
  const convoP: Promise<{ ok: true; view: ConvoView } | { ok: false; error: string } | null> = key
    ? getConversation(db, actor, key, now).then(
        (view) => ({ ok: true as const, view }),
        (err: unknown) => ({
          ok: false as const,
          error: err instanceof Error ? err.message : 'That conversation could not be opened',
        }),
      )
    : Promise.resolve(null);
  const cardOf = (id: string | null) =>
    id ? getClientCard(db, actor, id, now).catch(() => null) : Promise.resolve(null);
  // What the header offers: a new email (mail:compose, as the inbox decided it) and a new text (their own number).
  const keys = keysOrNull();
  const [convo, earlyCard, myPhone, context] = await Promise.all([
    convoP,
    cardOf(selectedRow?.contactId ?? null),
    getMyPhone(db, actor, { keys }).catch(() => null),
    surface === 'agency' ? loadActorContext(session.actor.userId) : Promise.resolve(null),
  ]);
  const mayCompose =
    Boolean(actor.agencyId) &&
    can(actor, 'mail:compose', {
      type: 'contact',
      agencyId: actor.agencyId ?? undefined,
      ownerId: actor.userId,
    });
  const mayText = Boolean(myPhone?.number);
  const mailConfig = mailConfigFromEnv();
  // Only the agency console shows the agency's own address: it is the owners' and admins' mailbox (ADR 0016).
  const agencyAddress =
    surface === 'agency' && mailConfig && context?.agencySlug
      ? agencyMailAddress(context.agencySlug, mailConfig)
      : null;
  const view = convo?.ok ? convo.view : null;
  const card: ClientCard | null =
    earlyCard ??
    (view?.contactId && view.contactId !== selectedRow?.contactId
      ? await cardOf(view.contactId)
      : null);
  const assignees: LeadAssignee[] =
    view?.mail?.lead && view.mail.mayAssignLead
      ? await listLeadAssignees(db, actor).catch(() => [])
      : [];

  // ADR 0062: the AI draft over an email reply — offered when this server has a model, drawn off when the person
  // switched AI email drafts off.
  const assist =
    view?.channel === 'email' &&
    view.reply.ok &&
    process.env.ANTHROPIC_API_KEY?.trim() &&
    process.env.INBOX_AI?.trim().toLowerCase() !== 'off'
      ? (await isSkillOn(db, actor, 'ai_email_drafts'))
        ? { on: true, offMessage: null }
        : {
            on: false,
            offMessage: skillOffMessage('ai_email_drafts', holderOf(actor.membershipRole)),
          }
      : null;

  const stats = centre?.stats;
  const here: View = { ch, f, q, c: keyStr };
  const back = href(base, here);
  const totalUnread = centre?.channels.reduce((n, c) => n + c.unread, 0) ?? 0;

  return (
    <>
      {/* The inbox's pull: new mail from Resend while this is open, so replies arrive without a webhook. */}
      {centre?.channels.some((c) => c.channel === 'email' && c.connected) ? <MailSync /> : null}
      <header className={lb.topbar}>
        <nav aria-label="Workspace views" className={s.inline} style={{ height: '100%' }}>
          <Link href={base} aria-current="page" className={lb.topTab}>
            <Icon name="forum" />
            <span>Messages</span>
          </Link>
        </nav>
        <span className={lb.livePill} title="This page refreshes by itself when a message arrives">
          <span className={lb.dot} />
          <span>Live Sync</span>
        </span>
      </header>

      <div className={lb.page}>
        <div className={lb.headRow}>
          <div>
            <h1 className={lb.h1}>Messages</h1>
            <p className={lb.sub}>
              {surface === 'agency'
                ? 'Unified agency communication centre'
                : 'Your conversations, every channel, in one place'}
              {agencyAddress ? (
                <>
                  {' · '}
                  <span title="Email sent here lands in Agency mailbox">{agencyAddress}</span>
                </>
              ) : null}
            </p>
          </div>
          <form action={markAllReadAction} className={lb.actions}>
            <input type="hidden" name="back" value={back} />
            {mayCompose ? (
              <Link href={`${base}/new`} className={lb.btn}>
                <Icon name="edit_square" className={lb.btnIcon} />
                <span>New email</span>
              </Link>
            ) : null}
            {mayText ? (
              <Link href={href(base, { ch, f, q, new: 'sms' })} className={lb.btn}>
                <Icon name="sms" className={lb.btnIcon} />
                <span>New text</span>
              </Link>
            ) : null}
            <button type="submit" className={lb.btn} disabled={!totalUnread}>
              <Icon name="done_all" className={lb.btnIcon} />
              <span>Mark all read</span>
            </button>
          </form>
        </div>

        {!mailConfig ? (
          <p className={s.banner} role="note">
            Email replies from buyers are not coming back here yet: inbound mail is not set up on
            this server, so they go to the agent’s own email. Setup: docs/DEPLOY.md → “Email
            conversations”.
          </p>
        ) : null}

        <section aria-label="Message metrics" className={lb.kpis}>
          <Kpi
            n={stats?.conversations ?? 0}
            label="Conversations"
            chip={`+${stats?.today ?? 0} today`}
            tone={lb.grey!}
          />
          <Kpi
            n={stats?.unread ?? 0}
            label="Unread"
            chip={`${stats?.waiting ?? 0} >15m`}
            tone={lb.blue!}
            title="Unread and waiting more than 15 minutes for a reply"
          />
          <Kpi
            n={stats?.unassigned ?? 0}
            label="Unassigned"
            chip={`${stats?.unassignedUnread ?? 0} unread`}
            tone={lb.amber!}
          />
          <Kpi
            n={stats?.priority ?? 0}
            label="Priority"
            chip="Hot leads"
            tone={lb.green!}
            title="Marked Very likely, or the AI read their open enquiry as urgent"
          />
        </section>

        {loadError ? (
          <p role="alert" className={s.error}>
            {loadError}
          </p>
        ) : null}
        {centre?.failed.length ? (
          <p role="status" className={s.banner}>
            {centre.failed.join(', ')} could not be loaded just now; everything else is listed
            below. Try refreshing in a minute.
          </p>
        ) : null}

        <section aria-label="Message communication hub" className={s.hubGrid}>
          {/* 1. Channels */}
          <div className={s.channels}>
            <div className={s.rowBetween}>
              <h2 className={s.title}>Inbox</h2>
              <span className={`${s.mono} ${s.muted}`}>{totalUnread} unread</span>
            </div>
            <form action={base} className={s.search} role="search">
              {ch ? <input type="hidden" name="ch" value={ch} /> : null}
              {f ? <input type="hidden" name="f" value={f} /> : null}
              <Icon name="search" className={s.searchIcon} />
              <input
                type="search"
                name="q"
                defaultValue={q ?? ''}
                placeholder="Search..."
                aria-label="Search conversations"
                maxLength={120}
              />
            </form>
            <Link
              href={href(base, { f, q })}
              className={`${s.allPill} ${!ch ? s.allPillOn : ''}`}
              aria-current={!ch ? 'true' : undefined}
            >
              <span>All</span>
              <span className={`${s.mono} ${s.variant}`}>{totalUnread}</span>
            </Link>
            <nav aria-label="Channels" className={s.channelList}>
              {(centre?.channels ?? []).map((c) => {
                const on = ch === c.channel;
                const inner = (
                  <>
                    <span className={s.channelLeft}>
                      <Icon name={CHANNEL_ICON[c.channel]} size={17} className={s.channelIcon} />
                      <span className={`${s.channelName} ${s.truncate}`}>{c.label}</span>
                    </span>
                    {c.connected ? (
                      <span className={`${s.mono} ${s.count} ${on ? s.countOn : ''}`}>
                        {c.unread}
                      </span>
                    ) : (
                      <span className={`${s.mono} ${s.muted}`}>
                        {notConnectedWord(c.channel, centre!.socialVisible)}
                      </span>
                    )}
                  </>
                );
                if (c.connected) {
                  return (
                    <Link
                      key={c.channel}
                      href={href(base, { ch: c.channel, f, q })}
                      className={`${s.channel} ${on ? s.channelOn : ''}`}
                      aria-current={on ? 'true' : undefined}
                    >
                      {inner}
                    </Link>
                  );
                }
                const connect = connectHref(c.channel, surface, centre!.socialVisible);
                return connect ? (
                  <Link
                    key={c.channel}
                    href={connect}
                    className={`${s.channel} ${s.channelOff}`}
                    title={`Connect ${c.label}`}
                  >
                    {inner}
                  </Link>
                ) : (
                  <span
                    key={c.channel}
                    className={`${s.channel} ${s.channelOff}`}
                    title={`${c.label} is not connected to the platform yet`}
                  >
                    {inner}
                  </span>
                );
              })}
            </nav>
            {centre?.socialVisible ? (
              <Link href="/social" className={`${s.link} ${s.manage}`}>
                <Icon name="settings" size={15} />
                <span>Manage Pages</span>
              </Link>
            ) : null}
          </div>

          {/* 2. Conversations */}
          <div className={s.list}>
            <div className={s.listHead}>
              <div className={s.rowBetween}>
                <h2 className={s.title}>Recent messages</h2>
                <span className={`${s.mono} ${s.muted}`}>{rows.length} active</span>
              </div>
              <p className={s.listSub}>
                {ch ? COMMS_CHANNEL_LABELS[ch] : 'All channels'} ·{' '}
                {q ? `matching “${q}”` : f ? COMMS_FOLDER_LABELS[f] : 'Latest conversations'}
              </p>
              <nav aria-label="Folders" className={s.folders}>
                <Link
                  href={href(base, { ch, q })}
                  className={`${s.folder} ${!f ? s.folderOn : ''}`}
                  aria-current={!f ? 'true' : undefined}
                >
                  All
                </Link>
                {(centre?.folders ?? []).map((k) => (
                  <Link
                    key={k}
                    href={href(base, { ch, f: k, q })}
                    className={`${s.folder} ${f === k ? s.folderOn : ''}`}
                    aria-current={f === k ? 'true' : undefined}
                  >
                    {COMMS_FOLDER_LABELS[k]}
                  </Link>
                ))}
              </nav>
            </div>
            <div className={s.convos}>
              {rows.length ? (
                rows.map((r) => (
                  <ConvoItem
                    key={r.key}
                    r={r}
                    on={r.key === keyStr}
                    href={href(base, { ch, f, q, c: r.key })}
                    now={now}
                  />
                ))
              ) : (
                <p className={s.empty}>
                  {f === 'unread' && !q && !ch
                    ? 'All caught up.'
                    : q || ch || f
                      ? 'Nothing matches. Clear the search or pick All.'
                      : 'No conversations yet. Email, texts and your connected Pages’ messages arrive here.'}
                </p>
              )}
            </div>
          </div>

          {/* 3. The thread */}
          <div className={s.thread}>
            {startingText && mayText ? (
              <div className={s.newText}>
                <NewTextForm base={href(base, { ch, f, q })} />
              </div>
            ) : view ? (
              <>
                {/* Read already (getConversation marked it); this refreshes the sidebar's unread count once. */}
                {view.channel === 'email' && selectedRow?.unread ? (
                  <MarkRead threadId={view.threadId!} unread />
                ) : null}
                <Thread
                  view={view}
                  now={now}
                  card={card}
                  assist={assist}
                  paths={paths}
                  assignees={assignees}
                  webUrl={process.env.NEXT_PUBLIC_WEB_URL ?? 'http://web.lvh.me:3000'}
                  inboundOn={mailConfig !== null}
                />
              </>
            ) : (
              <div className={s.blank}>
                {convo && !convo.ok ? convo.error : 'Pick a conversation to read it and reply.'}
              </div>
            )}
          </div>

          {/* 4. The client */}
          <aside aria-label="Client information" className={s.client}>
            <ClientPanel
              card={card}
              view={startingText ? null : view}
              editHref={href(base, { ...here, edit: 1 })}
              paths={paths}
              back={back}
              formError={editing ? undefined : formError}
            />
          </aside>
        </section>
      </div>

      {editing && card?.contact.mayUpdate ? (
        <ClassifyModal card={card} back={back} error={formError} />
      ) : null}
    </>
  );
}

function Kpi({
  n,
  label,
  chip,
  tone,
  title,
}: {
  n: number;
  label: string;
  chip: string;
  tone: string;
  title?: string;
}) {
  return (
    <div className={lb.kpi} title={title}>
      <div>
        <span className={lb.kpiNum}>{n}</span>
        <span className={lb.kpiLabel}>{label}</span>
      </div>
      <span className={`${lb.mono} ${lb.chip} ${tone}`}>{chip}</span>
    </div>
  );
}

function notConnectedWord(c: CommsChannel, socialVisible: boolean): string {
  if ((c === 'facebook' || c === 'instagram') && !socialVisible) return 'Admins';
  if (c === 'facebook' || c === 'instagram' || c === 'sms') return 'Connect';
  return 'Soon';
}

function connectHref(
  c: CommsChannel,
  surface: LeadsSurface,
  socialVisible: boolean,
): string | null {
  if ((c === 'facebook' || c === 'instagram') && socialVisible) return '/social';
  if (c === 'sms') return surface === 'agency' ? '/settings/phone' : '/my-phone';
  return null;
}

function ConvoItem({
  r,
  on,
  href: to,
  now,
}: {
  r: ConvoRow;
  on: boolean;
  href: string;
  now: Date;
}) {
  return (
    <Link
      href={to}
      className={`${s.convo} ${on ? s.convoOn : ''}`}
      aria-current={on ? 'true' : undefined}
    >
      <span className={s.avatar}>{initials(r.name)}</span>
      <span className={s.convoBody}>
        <span className={s.rowBetween}>
          <span className={`${s.title} ${s.truncate}`}>{r.name}</span>
          <span className={`${s.mono} ${s.muted}`}>{when(r.at, now)}</span>
        </span>
        <span className={`${s.preview} ${s.truncate}`}>
          {r.lastFromUs ? 'You: ' : ''}
          {r.preview}
        </span>
        <span className={s.rowBetween}>
          <span className={s.inline}>
            {r.unread ? <span className={`${s.pill} ${s.pillBlue}`}>New</span> : null}
            {r.tag && !r.hot ? <span className={`${s.pill} ${s.pillAmber}`}>{r.tag}</span> : null}
            {!r.unread && !r.tag ? (
              <span className={`${s.mono} ${s.muted}`}>{COMMS_CHANNEL_LABELS[r.channel]}</span>
            ) : null}
          </span>
          {r.hot ? (
            <span
              className={`${s.mono} ${s.textGreen} ${s.nowrap}`}
              title={r.hotByAi ? 'The AI read their open enquiry as urgent' : 'Marked Very likely'}
            >
              Hot lead
              {r.hotByAi ? <span className={s.ai}>AI</span> : null}
            </span>
          ) : (
            <span className={`${s.mono} ${s.muted} ${s.truncate}`}>
              {r.assigneeName ?? 'Unassigned'}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

const KIND_LABEL: Record<LeadKind, string> = {
  enquiry: 'Enquiry',
  inspection: 'Inspection',
  offer: 'Offer',
  appraisal: 'Appraisal',
};
const INTENT_LABEL: Record<string, string> = {
  selling: 'Selling',
  buying: 'Buying',
  renting: 'Renting',
};

function Thread({
  view,
  now,
  card,
  assist,
  paths,
  assignees,
  webUrl,
  inboundOn,
}: {
  view: ConvoView;
  now: Date;
  card: ClientCard | null;
  assist: { on: boolean; offMessage: string | null } | null;
  paths: ReturnType<typeof surfacePaths>;
  assignees: LeadAssignee[];
  webUrl: string;
  inboundOn: boolean;
}) {
  const awaiting =
    view.messages.length > 0 && view.messages[view.messages.length - 1]!.direction === 'in';
  const mail = view.mail;
  const lead = mail?.lead ?? null;
  const mailById = new Map<string, MailMessageView>((mail?.messages ?? []).map((m) => [m.id, m]));
  const target: ReplyTarget =
    view.channel === 'email'
      ? { channel: 'email', threadId: view.threadId! }
      : view.channel === 'sms'
        ? { channel: 'sms', to: view.to! }
        : { channel: 'social', identityId: view.key.slice('social:'.length) };
  const maxLength =
    view.channel === 'email'
      ? MAX_REPLY_LENGTH
      : view.channel === 'sms'
        ? SMS_MAX_LENGTH
        : MAX_SOCIAL_REPLY_BYTES;
  const profile = view.contactId ? `${paths.contacts}/${view.contactId}` : null;

  let lastDay = '';
  return (
    <>
      <div className={s.threadHead}>
        <div className={s.threadWho}>
          <span className={s.avatar}>{initials(view.name)}</span>
          <span className={s.threadWhoText}>
            <h2 className={`${s.title} ${s.truncate}`}>{view.name}</h2>
            <span className={`${s.listSub} ${s.truncate}`}>
              {COMMS_CHANNEL_LABELS[view.channel]}{' '}
              {lead ? KIND_LABEL[lead.kind].toLowerCase() : 'conversation'} ·{' '}
              {lead?.address ?? card?.lead?.address ?? view.detail}
            </span>
          </span>
        </div>
        <div className={s.headTools}>
          {view.intent && INTENT_LABEL[view.intent] ? (
            <span
              className={`${s.pill} ${s.pillBlue} ${s.nowrap}`}
              title="Read by AI from their words: a label only"
            >
              {INTENT_LABEL[view.intent]}
              <span className={s.ai}>AI</span>
            </span>
          ) : null}
          <span className={`${s.pill} ${awaiting ? s.pillGreen : s.pillGrey}`}>
            {awaiting ? 'Open' : 'Replied'}
          </span>
          {card ? (
            <Link
              href={tabPath(paths.board, card.contact.id, 'tasks')}
              className={s.square}
              aria-label={`Add a follow-up task for ${view.name}`}
              title="Follow up later"
            >
              <Icon name="schedule" size={17} />
            </Link>
          ) : null}
        </div>
      </div>

      {lead ? (
        <div className={s.leadBar}>
          <span className={s.control}>
            Status
            <LeadStatusControl
              leadId={lead.id}
              status={lead.status}
              mayUpdate={mail!.mayUpdateLead}
            />
          </span>
          <span className={s.control}>
            Assigned to
            <LeadAssignControl
              leadId={lead.id}
              kind={lead.kind}
              assignedTo={lead.assignedTo}
              assigneeName={lead.assigneeName}
              assignees={mail!.mayAssignLead ? assignees : []}
            />
          </span>
          {lead.phone ? (
            <a href={`tel:${lead.phone}`} className={s.mono}>
              {lead.phone}
            </a>
          ) : null}
          <a
            href={
              lead.kind === 'offer' || !lead.listingId
                ? `${webUrl}/property/${lead.propertyId}`
                : `${webUrl}/listing/${lead.listingId}`
            }
            target="_blank"
            rel="noopener"
            className={`${s.link} ${s.truncate}`}
            aria-label={`${lead.address} (opens the public page in a new tab)`}
          >
            {lead.address} ↗
          </a>
        </div>
      ) : null}

      <div className={s.stream} aria-live="polite">
        {view.messages.map((m) => {
          const day = DAY.format(m.at);
          const sep = day !== lastDay ? (lastDay = day) : null;
          const today = day === DAY.format(now);
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {sep ? (
                <span className={`${s.mono} ${s.day}`}>
                  {today ? `Today · ${TIME.format(m.at)}` : SHORT.format(m.at)}
                </span>
              ) : null}
              <div className={m.direction === 'in' ? s.msgIn : s.msgOut}>
                <div className={`${s.bubble} ${m.failed ? s.bubbleFailed : ''}`}>
                  {m.text || '(no text)'}
                  <MailExtras m={mailById.get(m.id)} from={view.name} />
                </div>
                <div className={s.meta}>
                  <span className={`${s.mono} ${s.muted}`}>
                    {m.direction === 'in' ? view.name : (m.byName ?? 'You')} · {TIME.format(m.at)}
                    {m.note ? ` · ${m.note}` : ''}
                  </span>
                  {m.direction === 'out' ? (
                    m.failed ? (
                      <span className={`${s.mono} ${s.failed}`}>
                        Not sent: {m.failed}
                        {mailById.get(m.id)?.status === 'failed' ? (
                          <>
                            {' '}
                            <RetrySend messageId={m.id} />
                            {mailById.get(m.id)!.failedViaGmail ? (
                              <>
                                {' · '}
                                <RetrySend messageId={m.id} platform />
                              </>
                            ) : null}
                          </>
                        ) : null}
                      </span>
                    ) : (
                      <Icon name="done_all" size={15} className={s.textGreen} />
                    )
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
        {!view.messages.length ? <p className={s.empty}>No messages yet.</p> : null}
      </div>

      {view.reply.ok ? (
        <>
          {mail ? (
            <p className={`${s.listSub} ${s.sendFrom}`}>
              {mail.sendFrom ? `${mail.sendFrom} · ` : ''}
              {inboundOn
                ? `When ${view.name} replies, it comes back here.`
                : `Until inbound mail is set up, ${view.name}’s replies go to your own email.`}
            </p>
          ) : null}
          <Composer
            key={view.key}
            target={target}
            name={view.name}
            maxLength={maxLength}
            assist={assist}
            calendarHref={paths.calendar}
            profileHref={profile}
          />
        </>
      ) : (
        <div className={s.composeArea}>
          <p className={s.note}>{view.reply.why}</p>
        </div>
      )}
    </>
  );
}

/** An email's extras inside its bubble: the original formatting (sandboxed, closed), the files it named. */
function MailExtras({ m, from }: { m: MailMessageView | undefined; from: string }) {
  if (!m || (!m.html && !m.attachments.length) || m.direction === 'out') return null;
  return (
    <>
      {m.html ? (
        <details className={s.original}>
          <summary>View original formatting</summary>
          {/* No scripts, no same-origin, every remote fetch blocked: packages/core/src/mail/sandbox.ts. */}
          <iframe
            className={s.frame}
            title={`Email from ${from}`}
            sandbox={EMAIL_FRAME_SANDBOX}
            referrerPolicy="no-referrer"
            loading="lazy"
            srcDoc={sandboxedEmailDocument(m.html)}
          />
        </details>
      ) : null}
      {m.attachments.length ? (
        <span className={s.files}>
          {m.attachments.map((a, i) => (
            <span
              key={`${a.filename}-${i}`}
              className={`${s.pill} ${s.pillGrey}`}
              title="Attachments are listed but not kept yet"
            >
              📎 {a.filename}
            </span>
          ))}
        </span>
      ) : null}
    </>
  );
}

function ClientPanel({
  card,
  view,
  editHref,
  paths,
  back,
  formError,
}: {
  card: ClientCard | null;
  view: ConvoView | null;
  editHref: string;
  paths: ReturnType<typeof surfacePaths>;
  back: string;
  formError: string | undefined;
}) {
  const social = view?.key.startsWith('social:') ? view.key.slice('social:'.length) : null;
  if (!view) {
    return <h2 className={s.title}>Client information</h2>;
  }
  if (!card) {
    return (
      <>
        <h2 className={s.title}>Client information</h2>
        <div className={s.profile}>
          <div className={s.threadWho}>
            <span className={`${s.avatar} ${s.avatarSoft} ${s.avatarLg}`}>
              {initials(view.name)}
            </span>
            <span className={s.threadWhoText}>
              <span className={`${s.title} ${s.truncate}`}>{view.name}</span>
              <span className={`${s.listSub} ${s.truncate}`}>{view.detail}</span>
            </span>
          </div>
        </div>
        <p className={s.note}>
          {view.contactId
            ? 'You cannot open this person’s contact.'
            : social
              ? 'Not tied to a contact yet. Tie them by their email to see their details here.'
              : 'Not a contact yet.'}
        </p>
        {social && !view.contactId ? (
          <form action={tieSenderAction} className={s.tie}>
            <input type="hidden" name="identityId" value={social} />
            <input type="hidden" name="back" value={back} />
            <input
              type="email"
              name="email"
              required
              placeholder="Contact’s email"
              aria-label={`Tie ${view.name} to the contact with this email`}
              className={s.input}
            />
            <button type="submit" className={lb.btn}>
              Tie
            </button>
          </form>
        ) : null}
        {formError ? (
          <p className={s.error} role="alert">
            {formError}
          </p>
        ) : null}
        {!view.contactId && !social ? (
          <div className={s.quick}>
            <QuickLink href={paths.newContact} icon="person_add" label="Add as a contact" />
          </div>
        ) : null}
      </>
    );
  }
  const c = card.contact;
  const types = CLIENT_TYPE_ROLES.filter((r) => c.roles.includes(r));
  const otherRoles = c.roles.filter((r) => !(CLIENT_TYPE_ROLES as readonly string[]).includes(r));
  const photo = mediaUrl(card.listing?.photoKey);
  const ai = card.lead?.ai;
  const hot = c.likelihood === 'very_likely' || ai?.urgency === 'high';
  const profile = `${paths.contacts}/${c.id}`;
  const facts = card.listing
    ? [
        card.listing.priceDisplay,
        card.listing.bedrooms != null ? `${card.listing.bedrooms} Bed` : null,
        card.listing.bathrooms != null ? `${card.listing.bathrooms} Bath` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  return (
    <>
      <div className={s.rowBetween}>
        <h2 className={s.title}>Client information</h2>
        <Link
          href={profile}
          className={s.square}
          aria-label={`Open ${c.name}’s full profile`}
          style={{ border: 0, width: 28, height: 28 }}
        >
          <Icon name="more_horiz" size={17} />
        </Link>
      </div>

      <div className={s.profile}>
        <div className={s.rowBetween} style={{ alignItems: 'flex-start' }}>
          <div className={s.threadWho}>
            <span className={`${s.avatar} ${s.avatarSoft} ${s.avatarLg}`}>{initials(c.name)}</span>
            <span className={s.threadWhoText}>
              <span className={`${s.title} ${s.truncate}`}>{c.name}</span>
              <span className={`${s.listSub} ${s.truncate}`}>{c.email ?? c.phone ?? ''}</span>
            </span>
          </div>
          {c.mayUpdate ? (
            <Link href={editHref} className={s.editBtn} scroll={false}>
              <Icon name="tune" size={15} className={s.variant} />
              <span>Edit</span>
            </Link>
          ) : null}
        </div>
        <div className={s.badges}>
          {types.map((r) => (
            <span key={r} className={`${s.pill} ${s.pillGreen}`}>
              {TYPE_LABEL[r]}
            </span>
          ))}
          {otherRoles.map((r) => (
            <span key={r} className={`${s.pill} ${s.pillGrey}`}>
              {CONTACT_ROLE_LABELS[r]}
            </span>
          ))}
          {c.likelihood ? (
            <span className={`${s.pill} ${s.pillBlue}`}>
              {CONTACT_LIKELIHOOD_LABELS[c.likelihood]}
            </span>
          ) : null}
          {c.email && c.phone ? <span className={`${s.mono} ${s.muted}`}>{c.phone}</span> : null}
        </div>
      </div>

      <div className={s.field}>
        <span className={s.label}>Assigned agent</span>
        <div className={s.agentBox}>
          <span className={s.agentName}>
            {c.assigneeName ? (
              <span className={`${s.avatar} ${s.avatarSm}`}>{initials(c.assigneeName)}</span>
            ) : (
              <Icon name="person_off" className={s.muted} />
            )}
            <span className={s.truncate}>{c.assigneeName ?? 'Unassigned'}</span>
          </span>
          {c.mayAssign ? (
            <Link href={profile} className={s.link}>
              Change
            </Link>
          ) : null}
        </div>
      </div>

      {card.lead ? (
        <div className={s.field}>
          <span className={s.label}>Interested property</span>
          <div className={s.property}>
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a storage URL at card size; next/image adds nothing here
              <img src={photo} alt={card.lead.address} loading="lazy" />
            ) : null}
            <div className={s.propertyBody}>
              <span className={s.title}>{card.lead.address}</span>
              {facts ? <span className={s.listSub}>{facts}</span> : null}
            </div>
          </div>
        </div>
      ) : null}

      {card.lead ? (
        <div className={s.field}>
          <span className={s.label}>AI insights</span>
          <div className={s.insight}>
            <div className={s.rowBetween}>
              {hot ? (
                <span className={`${s.pill} ${s.pillGreen}`}>Hot lead</span>
              ) : (
                <span className={`${s.pill} ${s.pillGrey}`}>
                  {card.lead.kind === 'offer' ? 'Offer' : 'Open enquiry'}
                </span>
              )}
              {card.score ? (
                <span
                  className={`${s.mono} ${s.variant}`}
                  title={`Lead score, a fixed rule: ${card.score.why.join(', ')}`}
                >
                  Lead score {card.score.score}
                </span>
              ) : null}
            </div>
            {ai?.summary ? (
              <>
                <p>{ai.summary}</p>
                <span className={`${s.mono} ${s.muted}`}>AI generated · from their enquiry</span>
              </>
            ) : (
              <p>No AI reading of their enquiry yet.</p>
            )}
          </div>
        </div>
      ) : null}

      <div className={s.quick}>
        <span className={s.label}>Quick actions</span>
        <QuickLink href={profile} icon="person" label="View client profile" />
        <QuickLink href={tabPath(paths.board, c.id, 'tasks')} icon="add_task" label="Create task" />
        <QuickLink href={paths.calendar} icon="event" label="Schedule inspection" />
      </div>

      {social ? (
        <form action={tieSenderAction} className={s.untie}>
          <input type="hidden" name="identityId" value={social} />
          <input type="hidden" name="email" value="" />
          <input type="hidden" name="back" value={back} />
          <span className={s.listSub}>
            This {view?.channel === 'instagram' ? 'Instagram' : 'Facebook'} sender is tied to{' '}
            {c.name}.
          </span>
          <button type="submit" className={s.link}>
            Untie
          </button>
        </form>
      ) : null}
    </>
  );
}

function QuickLink({ href: to, icon, label }: { href: string; icon: string; label: string }) {
  return (
    <Link href={to} className={s.quickBtn}>
      <span className={s.quickLeft}>
        <Icon name={icon} className={s.variant} />
        <span>{label}</span>
      </span>
      <Icon name="chevron_right" size={15} className={s.muted} />
    </Link>
  );
}

/** `?edit=1`: a server-drawn modal; its form posts to `setClassificationAction` and comes back here. No JavaScript. */
function ClassifyModal({
  card,
  back,
  error,
}: {
  card: ClientCard;
  back: string;
  error: string | undefined;
}) {
  const c = card.contact;
  return (
    <div
      className={`${hub.hub} ${s.scrim}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="classify-title"
    >
      <Link href={back} className={s.scrimClose} aria-label="Close" scroll={false} tabIndex={-1} />
      <form action={setClassificationAction} className={s.modal}>
        <input type="hidden" name="contactId" value={c.id} />
        <input type="hidden" name="back" value={back} />
        <div className={s.modalHead}>
          <div>
            <h2 id="classify-title" className={s.title}>
              Client Role &amp; Action Likelihood
            </h2>
            <p className={s.listSub}>Update role and buying or selling readiness for {c.name}.</p>
          </div>
          <Link href={back} className={s.tool} aria-label="Close" scroll={false}>
            <Icon name="close" size={18} />
          </Link>
        </div>
        <div className={s.modalBody}>
          <fieldset className={s.group}>
            <legend className={s.groupLabel}>Client type</legend>
            <div className={s.types} style={{ marginTop: 8 }}>
              {CLIENT_TYPE_ROLES.map((r) => (
                <label key={r} className={`${s.type} ${s.choice}`}>
                  <input
                    type="checkbox"
                    name="type"
                    value={r}
                    defaultChecked={c.roles.includes(r)}
                  />
                  <Icon name={TYPE_ICON[r]} />
                  <span>{TYPE_LABEL[r]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className={s.group}>
            <legend className={s.groupLabel}>Likelihood to take action</legend>
            <div className={s.likelyList} style={{ marginTop: 8 }}>
              {CONTACT_LIKELIHOODS.map((l) => (
                <label key={l} className={`${s.likely} ${s.choice}`}>
                  <input
                    type="radio"
                    name="likelihood"
                    value={l}
                    defaultChecked={c.likelihood === l}
                  />
                  <span>
                    <span className={s.likelyName}>{CONTACT_LIKELIHOOD_LABELS[l]}</span>
                    <span className={s.likelyWhy}>{LIKELY_WHY[l][0]}</span>
                  </span>
                  <span className={`${s.mono} ${s.pill} ${LIKELY_WHY[l][2]}`}>
                    {LIKELY_WHY[l][1]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {error ? (
            <p className={s.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className={s.modalFoot}>
          <Link href={back} className={lb.btn} scroll={false}>
            Cancel
          </Link>
          <button type="submit" className={lb.btnDark}>
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
