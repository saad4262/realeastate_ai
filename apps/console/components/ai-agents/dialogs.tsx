'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import type { AgentScheduled, AgentUpcoming, ScheduledState } from '@repo/core/ai-agents';
import type { HubRecommendation } from '@repo/core/live-hub';
import { useToast } from '@/components/toast';
import { approveProposedActionAction, cancelProposedActionAction, rejectProposedActionAction } from '@/lib/assistant-actions';
import { editProposedEmailAction, resolveHubSignalAction } from '@/lib/live-hub-actions';
import { resolveOpportunityAction } from '@/lib/opportunity-actions';
import hub from '../live-hub/live-hub.module.css';
import { hubHref } from '../live-hub/paths';
import { agentsBase, assistantHome, calendarPath, contactPath, type AgentsSurface } from './paths';
import s from './ai-agents.module.css';

/**
 * The three popups of an agent's Intelligence (ADR 0132), shared by the side panel and the View All pages. Every button
 * is one of the platform's own actions — the assistant's approve / reject / cancel, Live Hub's email edit, the
 * opportunities' Done / Dismiss — and the server asks can() again; nothing here decides who may do what.
 */

// ── Words and times ─────────────────────────────────────

export function dayParts(at: Date, timeZone: string): { day: string; mon: string } {
  const p = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone }).formatToParts(at);
  return { day: p.find((x) => x.type === 'day')?.value ?? '', mon: (p.find((x) => x.type === 'month')?.value ?? '').toUpperCase() };
}

/** "Monday · 10:00 AM". */
export function weekdayTime(at: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-AU', { weekday: 'long', timeZone }).format(at);
  const time = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(at).toUpperCase();
  return `${day} · ${time}`;
}

/** "Mon 14 Dec, 9:00 AM". */
export function shortWhen(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(at);
}

export const SCHEDULED_WORDS: Record<ScheduledState, string> = {
  awaiting: 'Awaiting approval',
  scheduled: 'Scheduled to send',
  running: 'Running',
  sent: 'Sent',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

export function scheduledTone(state: ScheduledState): string | undefined {
  if (state === 'sent' || state === 'scheduled') return hub.toneOk;
  if (state === 'awaiting' || state === 'running') return hub.toneWarn;
  if (state === 'failed') return hub.toneBad;
  return hub.toneQuiet;
}

export function upcomingTone(status: string): string | undefined {
  return status === 'scheduled' ? hub.toneOk : hub.toneWarn;
}
export const UPCOMING_WORDS: Record<string, string> = { scheduled: 'Confirmed', rescheduled: 'Rescheduled' };

export function priorityTone(p: HubRecommendation['priority']): string | undefined {
  return p === 'high' ? hub.toneBad : p === 'medium' ? hub.toneWarn : hub.toneQuiet;
}
export const PRIORITY_WORDS: Record<HubRecommendation['priority'], string> = { high: 'Urgent', medium: 'Review', low: 'When you can' };

// ── The frame ──────────────────────────────────────────

function Dialog({ eyebrow, title, chip, onClose, children, foot }: { eyebrow?: ReactNode; title: string; chip?: ReactNode; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div role="presentation" className={hub.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="ai-agent-dialog-title" className={hub.modal}>
        <header className={hub.modalHead}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            {chip}
            {eyebrow ? <span className={s.eyebrow}>{eyebrow}</span> : null}
            <h2 id="ai-agent-dialog-title" className={hub.modalTitle}>
              {title}
            </h2>
          </div>
          <button type="button" aria-label="Close" className={hub.roundBtn} onClick={onClose}>
            <span className={`${hub.i} ${hub.i18}`} aria-hidden="true">close</span>
          </button>
        </header>
        <div className={hub.modalBody}>{children}</div>
        <footer className={hub.modalFoot}>{foot}</footer>
      </section>
    </div>
  );
}

function useRun(onClose: () => void) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) {
        setError(r.error ?? 'That did not work. Try again.');
        return;
      }
      toast({ title: done, variant: 'success' });
      onClose();
      router.refresh();
    });
  return { pending, error, run };
}

// ── Upcoming ───────────────────────────────────────────

export function UpcomingDialog({ item, surface, timeZone, onClose }: { item: AgentUpcoming; surface: AgentsSurface; timeZone: string; onClose: () => void }) {
  const tz = item.timezone || timeZone;
  return (
    <Dialog
      title={item.title}
      chip={<span className={`${hub.chip} ${upcomingTone(item.status)}`}>{UPCOMING_WORDS[item.status] ?? item.status}</span>}
      onClose={onClose}
      foot={
        <>
          <Link href={calendarPath(surface)} className={hub.btn}>
            Open calendar
          </Link>
          <button type="button" className={`${hub.btnFill} ${hub.btnPrimary}`} onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className={s.dl}>
        <div>
          <span>Type: </span>
          <span>{item.type}</span>
        </div>
        {item.contactName ? (
          <div>
            <span>Contact: </span>
            {item.contactId ? <Link href={contactPath(surface, item.contactId)} style={{ textDecoration: 'underline' }}>{item.contactName}</Link> : <span>{item.contactName}</span>}
          </div>
        ) : null}
        <div>
          <span>Date &amp; time: </span>
          <span>
            {dayParts(item.startsAt, tz).day} {dayParts(item.startsAt, tz).mon} · {weekdayTime(item.startsAt, tz)} – {new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz }).format(item.endsAt).toUpperCase()}
          </span>
        </div>
        {item.location || item.meetingUrl ? (
          <div>
            <span>Location: </span>
            <span>{item.location ?? item.meetingUrl}</span>
          </div>
        ) : null}
        {item.agentName ? (
          <div>
            <span>Agent: </span>
            <span>{item.agentName}</span>
          </div>
        ) : null}
      </div>
      {item.notes ? <div className={s.note}>{item.notes}</div> : null}
    </Dialog>
  );
}

// ── Scheduled ──────────────────────────────────────────

export function ScheduledDialog({ item, surface, base, timeZone, onClose }: { item: AgentScheduled; surface: AgentsSurface; base: string; timeZone: string; onClose: () => void }) {
  const { pending, error, run } = useRun(onClose);
  const lines = item.card?.lines ?? [];
  const [subject, setSubject] = useState(lines.find((l) => l.label === 'Subject')?.value ?? '');
  const [body, setBody] = useState(item.card?.text?.value ?? '');
  const routineId = item.source === 'routine' ? item.id : null;
  return (
    <Dialog
      eyebrow={`${item.source === 'routine' ? 'Routine' : 'Card'} · ${SCHEDULED_WORDS[item.state]}`}
      title={item.title}
      onClose={onClose}
      foot={
        <>
          <span className={hub.footActions}>
            {item.conversationId ? (
              <Link href={`${assistantHome(surface)}?c=${item.conversationId}`} className={hub.btn}>
                Open the chat
              </Link>
            ) : null}
            {item.source === 'card' && item.state === 'scheduled' ? (
              <button type="button" className={`${hub.btn} ${hub.btnBad}`} disabled={pending} onClick={() => run(() => cancelProposedActionAction(item.id), 'Cancelled')}>
                Cancel scheduled
              </button>
            ) : null}
            {item.source === 'card' && item.state === 'awaiting' ? (
              <button type="button" className={`${hub.btn} ${hub.btnBad}`} disabled={pending} onClick={() => run(() => rejectProposedActionAction(item.id), 'Rejected')}>
                Reject
              </button>
            ) : null}
          </span>
          <span className={hub.footActions}>
            {item.editable ? (
              <button type="button" className={hub.btn} disabled={pending || !subject.trim() || !body.trim()} onClick={() => run(() => editProposedEmailAction(item.id, subject, body), 'Saved')}>
                Save edit
              </button>
            ) : null}
            {item.source === 'card' && item.state === 'awaiting' ? (
              <button type="button" className={`${hub.btnFill} ${hub.btnOk}`} disabled={pending} onClick={() => run(() => approveProposedActionAction(item.id, null), 'Approved')}>
                Approve
              </button>
            ) : routineId ? (
              <Link href={`${base}/routines/${encodeURIComponent(routineId)}`} className={`${hub.btnFill} ${hub.btnPrimary}`}>
                Open routine
              </Link>
            ) : (
              <button type="button" className={`${hub.btnFill} ${hub.btnPrimary}`} onClick={onClose}>
                Close
              </button>
            )}
          </span>
        </>
      }
    >
      <div className={s.dl}>
        <div>
          <span>{item.state === 'scheduled' ? 'Scheduled for: ' : item.state === 'sent' ? 'Sent: ' : item.state === 'failed' ? 'Failed: ' : item.state === 'awaiting' ? (item.runAt ? 'Sends: ' : 'Made: ') : 'When: '}</span>
          <span>{item.at ? shortWhen(item.at, timeZone) : '—'}</span>
        </div>
        {item.card?.contact?.name ? (
          <div>
            <span>For: </span>
            <span>{item.card.contact.name}</span>
          </div>
        ) : null}
        {lines
          .filter((l) => !(item.editable && l.label === 'Subject'))
          .map((l) => (
            <div key={l.label}>
              <span>{l.label}: </span>
              <span>{l.value}</span>
            </div>
          ))}
      </div>
      {item.error ? <div className={s.note}><strong>Why it failed:</strong> {item.error}</div> : null}
      {item.editable ? (
        <>
          <label className={s.field}>
            <span className={s.label}>Subject</span>
            <input className={s.fieldInput} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className={s.field}>
            <span className={s.label}>Email content</span>
            <textarea className={s.textarea} rows={6} value={body} maxLength={10000} onChange={(e) => setBody(e.target.value)} />
          </label>
        </>
      ) : item.card?.text ? (
        <div className={s.field}>
          <span className={s.label}>{item.card.text.label}</span>
          <div className={s.note} style={{ whiteSpace: 'pre-wrap' }}>{item.card.text.value}</div>
        </div>
      ) : null}
      {item.card?.notes?.length ? <div className={s.note}>{item.card.notes.join(' ')}</div> : null}
      {error ? <p role="alert" className={hub.error}>{error}</p> : null}
    </Dialog>
  );
}

// ── Reminders ──────────────────────────────────────────

export function ReminderDialog({ item, surface, agentSlug, onClose }: { item: HubRecommendation; surface: AgentsSurface; agentSlug: string; onClose: () => void }) {
  const { pending, error, run } = useRun(onClose);
  const resolve = (status: 'done' | 'dismissed') =>
    run(() => (item.source === 'opportunity' ? resolveOpportunityAction(item.id, status) : resolveHubSignalAction(item.id, status)), status === 'done' ? 'Marked done' : 'Dismissed');
  return (
    <Dialog
      eyebrow={item.label}
      title={item.title}
      chip={<span className={`${hub.chip} ${priorityTone(item.priority)}`}>{PRIORITY_WORDS[item.priority]}</span>}
      onClose={onClose}
      foot={
        <>
          <span className={hub.footActions}>
            <button type="button" className={hub.btn} disabled={pending} onClick={() => resolve('dismissed')}>
              Dismiss
            </button>
            {item.contactId ? (
              <Link href={contactPath(surface, item.contactId)} className={hub.btn}>
                Open contact
              </Link>
            ) : item.openPath ? (
              <Link href={hubHref(surface, item.openPath)} className={hub.btn}>
                Open
              </Link>
            ) : null}
          </span>
          <span className={hub.footActions}>
            <button type="button" className={hub.btn} disabled={pending} onClick={() => resolve('done')}>
              Mark as done
            </button>
            <Link href={`${agentsBase(surface)}/${agentSlug}?ask=${encodeURIComponent(item.ask)}`} className={`${hub.btnFill} ${hub.btnPrimary}`}>
              Ask the agent
            </Link>
          </span>
        </>
      }
    >
      <div className={s.note}>
        <strong>Why this reminder:</strong> {item.detail}
      </div>
      {item.contactName ? (
        <div className={s.dl}>
          <div>
            <span>Contact: </span>
            <span>{item.contactName}</span>
          </div>
        </div>
      ) : null}
      {error ? <p role="alert" className={hub.error}>{error}</p> : null}
    </Dialog>
  );
}
