import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import type { LeadAssignee, LeadKind } from '@repo/core/leads';
import {
  EMAIL_FRAME_SANDBOX,
  sandboxedEmailDocument,
  snippet,
  stripQuotedReply,
  type MailMessageView,
  type MailThreadRow,
  type MailThreadView,
} from '@repo/core/mail';
import { LeadAssignControl, LeadStatusControl } from '../lead-triage';
import { Composer } from './composer';
import { LinkPending, MarkRead, RetrySend } from './islands';
import styles from './inbox.module.css';

/**
 * The mail-client pieces of the old console inbox (docs/adr/0016) — its page moved into Communication Centre (ADR 0135);
 * the contact profile's Emails tab and the admin's read-only inbox still read a thread this way. Laid out like a mail client rather than a
 * chat: a full-width list of conversations; opening one replaces the list with
 * the conversation, each message a full-width card — sender, recipient, date,
 * then the body — with older messages folded to one line. A Server Component;
 * the composer, the read marker and the retry button are the only islands, and
 * the folding is `<details>`, so it costs no JavaScript.
 *
 * The URL holds the state (`?folder=`, `?thread=`), so Back returns to the
 * list and a conversation can be linked from an email.
 *
 * Every "may" here (Offers folder, agency mailbox, composer, pickers) arrives
 * decided by can() in packages/core. Nothing here looks at a role (#2).
 */

const KIND_LABEL: Record<LeadKind, string> = {
  enquiry: 'Enquiry',
  inspection: 'Inspection',
  appraisal: 'Appraisal',
  offer: 'Offer',
};

function initial(name: string): string {
  return (name.trim().charAt(0) || '?').toUpperCase();
}

/** Whether the composer's assistant is on for this person, and if not, the switch's own words. */
export type ReplyAssistState = { on: boolean; offMessage: string | null };

/**
 * The list of conversations. Exported for the contact profile's Emails tab
 * (ADR 0018), which shows one person's threads with the same rows; where a row
 * opens is the caller's (`threadHref`), so each screen keeps its own URLs.
 */
export function ThreadList({
  rows,
  threadHref,
  emptyTitle,
  emptyHint,
}: {
  rows: MailThreadRow[];
  threadHref: (threadId: string) => string;
  emptyTitle: string;
  emptyHint: string;
}) {
  if (rows.length === 0) {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>{emptyTitle}</p>
        <p className={styles.emptyHint}>{emptyHint}</p>
      </div>
    );
  }

  return (
    <ul className={styles.list}>
      {rows.map((r) => (
        <li key={r.id} className={styles.item}>
          <Link href={threadHref(r.id)} className={`${styles.row} ${r.unread ? styles.unread : ''}`}>
            {r.unread ? <span className={styles.dot} aria-label="Unread" /> : <span className={styles.noDot} />}
            <span className={styles.sender}>{r.contactName || r.contactEmail}</span>
            <span className={styles.line}>
              {r.leadKind ? (
                <span className={`${styles.badge} ${r.leadKind === 'offer' ? styles.badgeOffer : ''}`}>
                  {KIND_LABEL[r.leadKind]}
                </span>
              ) : (
                <span className={`${styles.badge} ${styles.badgeMail}`}>Email</span>
              )}
              {r.leadStatus === 'new' ? <span className={`${styles.badge} ${styles.badgeNew}`}>New</span> : null}
              <span className={styles.subject}>{r.subject}</span>
              {r.preview ? (
                <span className={styles.snippet}>
                  {' — '}
                  {r.lastFromUs ? 'You: ' : ''}
                  {r.preview}
                </span>
              ) : null}
              {r.assigneeName ? <span className={styles.badge}>{r.assigneeName}</span> : null}
            </span>
            <time className={styles.time} dateTime={r.lastMessageAt.toISOString()}>
              <LocalTime iso={r.lastMessageAt.toISOString()} style="short" />
              <LinkPending />
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One conversation. Exported for the contact profile's Emails tab, like ThreadList. */
export function ThreadReader({
  view,
  unread,
  backHref,
  backLabel = '← Inbox',
  assignees,
  inboundOn,
  webUrl,
  readOnly = false,
  assist,
}: {
  view: MailThreadView;
  unread: boolean;
  backHref: string;
  backLabel?: string;
  assignees: LeadAssignee[];
  inboundOn: boolean;
  webUrl: string;
  /**
   * The platform admin's view (ADR 0049): no read mark (an admin looking must
   * not change anybody's unread state), no composer, no retry. can() refuses
   * all three anyway; this keeps the page from offering them.
   */
  readOnly?: boolean;
  /** ADR 0062: the assistant over the composer. */
  assist?: ReplyAssistState;
}) {
  const contact = view.contactName || view.contactEmail;
  const lead = view.lead;

  // Everything in order, the form message first. Older messages fold to one
  // line the way a mail client shows a long thread; the newest stays open.
  const items: ({ kind: 'opening' } | { kind: 'mail'; m: MailMessageView })[] = [
    ...(lead?.message ? [{ kind: 'opening' as const }] : []),
    ...view.messages.map((m) => ({ kind: 'mail' as const, m })),
  ];
  const openFrom = items.length <= 3 ? 0 : items.length - 1;

  return (
    <div>
      {readOnly ? null : <MarkRead threadId={view.id} unread={unread} />}

      <div className={styles.toolbar}>
        <Link href={backHref} className={styles.back}>
          {backLabel}
        </Link>
      </div>

      <header className={styles.threadHead}>
        <div className={styles.threadTitle}>
          <h2 className={styles.readerTitle}>{view.subject}</h2>
          {lead ? (
            <span className={`${styles.badge} ${lead.kind === 'offer' ? styles.badgeOffer : ''}`}>
              {KIND_LABEL[lead.kind]}
            </span>
          ) : (
            <span className={`${styles.badge} ${styles.badgeMail}`}>Agency mailbox</span>
          )}
        </div>
        {lead ? (
          <div className={styles.controls}>
            <span className={styles.control}>
              Status
              <LeadStatusControl leadId={lead.id} status={lead.status} mayUpdate={view.mayUpdateLead} />
            </span>
            <span className={styles.control}>
              Assigned to
              <LeadAssignControl
                leadId={lead.id}
                kind={lead.kind}
                assignedTo={lead.assignedTo}
                assigneeName={lead.assigneeName}
                assignees={view.mayAssignLead ? assignees : []}
              />
            </span>
            {lead.phone ? <a href={`tel:${lead.phone}`}>{lead.phone}</a> : null}
            <a
              href={
                lead.kind === 'offer' || !lead.listingId
                  ? `${webUrl}/property/${lead.propertyId}`
                  : `${webUrl}/listing/${lead.listingId}`
              }
              target="_blank"
              rel="noopener"
              aria-label={`${lead.address} (opens the public page in a new tab)`}
            >
              {lead.address} ↗
            </a>
          </div>
        ) : null}
      </header>

      <div className={styles.messages}>
        {items.map((item, i) =>
          item.kind === 'opening' && lead?.message ? (
            <MessageCard
              key="opening"
              open={i >= openFrom}
              fromName={contact}
              fromEmail={view.contactEmail}
              toLine={`to your agency · via the ${lead.kind === 'offer' ? 'offer' : 'enquiry'} form`}
              when={lead.createdAt}
              us={false}
              preview={snippet(lead.message)}
            >
              <div className={styles.bodyText}>{lead.message}</div>
            </MessageCard>
          ) : item.kind === 'mail' ? (
            <Message
              key={item.m.id}
              m={item.m}
              contact={contact}
              contactEmail={view.contactEmail}
              open={i >= openFrom}
              readOnly={readOnly}
            />
          ) : null,
        )}
        {items.length === 0 ? <p className={styles.alert}>No messages yet.</p> : null}
      </div>

      {readOnly ? (
        <p className={styles.readonly}>Read-only admin view.</p>
      ) : view.maySend ? (
        <Composer
          threadId={view.id}
          to={view.contactName ? `${view.contactName} <${view.contactEmail}>` : view.contactEmail}
          sendFrom={view.sendFrom}
          replyNote={
            inboundOn
              ? `When ${contact} replies, it comes back to this conversation.`
              : `Until inbound mail is set up, ${contact}'s email replies go to your own email.`
          }
          {...(assist ? { assist } : {})}
        />
      ) : (
        <p className={styles.readonly}>You can read this conversation, but replying is up to whoever it is assigned to.</p>
      )}
    </div>
  );
}

/** One message as a mail client shows it. Folded to one line when `open` is false. */
function MessageCard({
  open,
  fromName,
  fromEmail,
  toLine,
  when,
  us,
  preview,
  extra,
  children,
}: {
  open: boolean;
  fromName: string;
  fromEmail: string | null;
  toLine: string;
  when: Date;
  us: boolean;
  preview: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <details className={styles.message} open={open}>
      <summary className={styles.messageHead}>
        <span className={`${styles.avatar} ${us ? styles.avatarUs : ''}`} aria-hidden>
          {initial(fromName)}
        </span>
        <span className={styles.who}>
          <span className={styles.fromLine}>
            <span className={styles.fromName}>{fromName}</span>
            {fromEmail ? <span className={styles.fromEmail}>&lt;{fromEmail}&gt;</span> : null}
            {extra}
          </span>
          <span className={styles.toLine}>{toLine}</span>
          <span className={styles.collapsedSnippet}>{preview}</span>
        </span>
        <time className={styles.when} dateTime={when.toISOString()}>
          <LocalTime iso={when.toISOString()} />
        </time>
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}

function Message({
  m,
  contact,
  contactEmail,
  open,
  readOnly = false,
}: {
  m: MailMessageView;
  contact: string;
  contactEmail: string;
  open: boolean;
  readOnly?: boolean;
}) {
  const out = m.direction === 'out';
  const fromName = out ? m.authorName || 'Your agency' : m.fromName || m.fromEmail || contact;
  const shown = out ? m.text : stripQuotedReply(m.text);
  const quoted = !out && shown.length < m.text.trim().length;

  return (
    <MessageCard
      open={open}
      fromName={fromName}
      fromEmail={out ? null : m.fromEmail}
      toLine={out ? `to ${contact} <${contactEmail}>` : 'to your agency'}
      when={m.createdAt}
      us={out}
      preview={snippet(m.text)}
      extra={
        out && m.channel === 'email' ? (
          <span className={styles.tag}>replied by email</span>
        ) : !out && m.channel === 'website' ? (
          <span className={styles.tag}>sent from the website</span>
        ) : null
      }
    >
      <div className={styles.bodyText}>{shown || <span className={styles.note}>(no text)</span>}</div>

      {quoted ? (
        <details className={styles.more}>
          <summary>Show quoted text</summary>
          <div className={styles.quoted}>{m.text}</div>
        </details>
      ) : null}

      {/*
        The email as it was formatted, in a sandbox with no scripts, no
        same-origin and a policy that blocks every remote fetch — see
        packages/core/src/mail/sandbox.ts. Closed by default: the text above is
        the reading copy.
      */}
      {!out && m.html ? (
        <details className={styles.more}>
          <summary>View original formatting</summary>
          <iframe
            className={styles.frame}
            title={`Email from ${fromName}`}
            sandbox={EMAIL_FRAME_SANDBOX}
            referrerPolicy="no-referrer"
            loading="lazy"
            srcDoc={sandboxedEmailDocument(m.html)}
          />
        </details>
      ) : null}

      {m.attachments.length > 0 ? (
        <div className={styles.files}>
          {m.attachments.map((a, i) => (
            <span key={`${a.filename}-${i}`} className={styles.file} title="Attachments are listed but not kept yet">
              📎 {a.filename}
            </span>
          ))}
        </div>
      ) : null}

      {out && m.status === 'queued' ? <span className={styles.note}>Sending…</span> : null}
      {out && m.status === 'failed' ? (
        <span className={styles.noteError}>
          Not delivered{m.error && m.failedViaGmail ? ` — ${m.error}` : ''}.
          {readOnly ? null : (
            <>
              {' '}
              <RetrySend messageId={m.id} />
              {m.failedViaGmail ? <> · <RetrySend messageId={m.id} platform /></> : null}
            </>
          )}
        </span>
      ) : null}
      {out && m.status === 'sent' && m.sentVia ? <span className={styles.note}>{m.sentVia}</span> : null}
      {!out && m.error ? <span className={styles.noteWarn}>{m.error}</span> : null}
    </MessageCard>
  );
}
