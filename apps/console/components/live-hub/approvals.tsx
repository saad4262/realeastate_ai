'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { ASSISTANT_AGENT, hubAgent, type HubAgentKey } from '@repo/core/live-hub/agents';
import type { HubApprovalStatus } from '@repo/core/live-hub';
import { approveProposedActionAction, rejectProposedActionAction } from '@/lib/assistant-actions';
import { editProposedEmailAction } from '@/lib/live-hub-actions';
import { ago, clock, longDay } from './format';
import { useHubToast } from './toast';
import s from './live-hub.module.css';

/**
 * "Completed by AI · Awaiting approval" and its dialog (the design's task modal). Approve, Reject and Postpone are the
 * assistant's own server actions; Edit saves an email's subject and body through the hub's. Nothing here decides who
 * may do what: the buttons ask, core answers.
 */

export type ApprovalItem = {
  id: string;
  /** `proposed` waits for a click; the rest were decided by this person (shown after, read-only). */
  status: HubApprovalStatus;
  decidedAt: Date | null;
  finishedAt: Date | null;
  runAt: Date | null;
  error: string | null;
  tool: string;
  agent: HubAgentKey | null;
  origin: 'assistant' | 'workflow';
  title: string;
  contactName: string | null;
  lines: { label: string; value: string }[];
  text: { label: string; value: string } | null;
  notes: string[];
  figures: string[];
  recipients: number | null;
  createdAt: Date;
  expiresAt: Date;
  editable: boolean;
};

/** What core's editedEmailCard writes, so a saved draft shows at once, before the refreshed list arrives. */
const EDITED_NOTE = 'Changed by you before approval.';
function withDraft(item: ApprovalItem, draft: { subject: string; body: string } | undefined): ApprovalItem {
  if (!draft) return item;
  return {
    ...item,
    lines: item.lines.map((l) => (l.label === 'Subject' ? { ...l, value: draft.subject } : l)),
    text: { label: item.text?.label ?? 'Email', value: draft.body },
    figures: [],
    notes: item.notes.includes(EDITED_NOTE) ? item.notes : [...item.notes, EDITED_NOTE],
  };
}

const ORIGIN_WORDS = { assistant: 'From the assistant', workflow: 'From a workflow' } as const;

export function agentMeta(agent: HubAgentKey | null) {
  return agent ? hubAgent(agent) : { ...ASSISTANT_AGENT, key: null };
}

export function approvalSummary(a: Pick<ApprovalItem, 'contactName' | 'origin' | 'tool'>): string {
  const what = a.tool === 'send_email' || a.tool === 'draft_email' ? 'Prepared an email' : a.tool === 'send_template_email' ? 'Prepared a bulk email' : a.tool === 'send_template_sms' ? 'Prepared a bulk text' : 'Prepared this';
  return `${what}${a.contactName ? ` for ${a.contactName}` : ''}. Ready for review.`;
}

const STATUS_CHIP: Record<HubApprovalStatus, { label: string; tone: string }> = {
  proposed: { label: 'Completed', tone: s.toneOk! },
  done: { label: 'Approved', tone: s.toneBlue! },
  scheduled: { label: 'Scheduled', tone: s.toneBlue! },
  running: { label: 'Running', tone: s.toneBlue! },
  rejected: { label: 'Rejected', tone: s.toneQuiet! },
  failed: { label: 'Failed', tone: s.toneBad! },
};

/** The time a row shows: when it was made while it waits, when it was decided or ran after. */
function rowTime(a: Pick<ApprovalItem, 'status' | 'createdAt' | 'decidedAt' | 'finishedAt'>): Date {
  return a.status === 'proposed' ? a.createdAt : (a.finishedAt ?? a.decidedAt ?? a.createdAt);
}

/** One line on what became of a decided card. */
export function decidedSummary(a: Pick<ApprovalItem, 'status' | 'runAt' | 'error'>, timeZone: string): string {
  switch (a.status) {
    case 'done':
      return 'You approved it, and it is done.';
    case 'scheduled':
      return a.runAt ? `You approved it. It runs ${longDay(a.runAt, timeZone)} at ${clock(a.runAt, timeZone)}.` : 'You approved it for later.';
    case 'running':
      return 'You approved it. It is running now.';
    case 'rejected':
      return 'You rejected it. Nothing was done.';
    case 'failed':
      return `You approved it, but it could not be done${a.error ? `: ${a.error}` : '.'}`;
    default:
      return '';
  }
}

export function ApprovalRows({
  items,
  now,
  timeZone,
  scheduling,
  limit,
  emptyText,
}: {
  items: ApprovalItem[];
  now: Date;
  timeZone: string;
  scheduling: boolean;
  /** The first few show; the rest open with "Show more". */
  limit?: number;
  emptyText: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const shown = limit && !expanded ? items.slice(0, limit) : items;
  const hidden = limit ? items.length - limit : 0;
  const [drafts, setDrafts] = useState<Record<string, { subject: string; body: string }>>({});
  const found = items.find((i) => i.id === openId);
  const open = found ? withDraft(found, drafts[found.id]) : null;
  return (
    <>
      <div className={s.panel}>
        {shown.length === 0 ? <p className={s.empty}>{emptyText}</p> : null}
        {shown.map((a) => {
          const meta = agentMeta(a.agent);
          const chip = STATUS_CHIP[a.status];
          return (
            <article key={a.id} className={s.row} data-status={a.status}>
              <div className={s.rowMain}>
                <div className={s.meta}>
                  <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">{meta.icon}</span>
                  <span className={s.agentName}>{meta.name}</span>
                  <span className={`${s.chip} ${chip.tone}`}>{chip.label}</span>
                  <span className={s.time}>{ago(rowTime(a), now, timeZone)}</span>
                </div>
                <h3 className={s.rowTitle}>{a.title}</h3>
                <p className={s.rowText}>{a.status === 'proposed' ? approvalSummary(a) : decidedSummary(a, timeZone)}</p>
              </div>
              <button type="button" className={`${s.btn} ${s.stretch}`} onClick={() => setOpenId(a.id)}>
                <span className={`${s.i} ${s.i16} ${s.btnIcon}`} aria-hidden="true">visibility</span>
                <span>View</span>
              </button>
            </article>
          );
        })}
        {hidden > 0 ? (
          <button type="button" className={s.moreBtn} aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
            <span>{expanded ? 'Show less' : `Show ${hidden} more`}</span>
            <span className={`${s.i} ${s.i16}`} aria-hidden="true">{expanded ? 'expand_less' : 'expand_more'}</span>
          </button>
        ) : null}
      </div>
      {open ? <ApprovalDialog item={open} now={now} timeZone={timeZone} scheduling={scheduling} onClose={() => setOpenId(null)} onSaved={(d) => setDrafts((all) => ({ ...all, [d.id]: { subject: d.subject, body: d.body } }))} /> : null}
    </>
  );
}

/** `datetime-local` value for an instant, in the browser's clock (the picker's own). */
function localInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function ApprovalDialog({ item, now, timeZone, scheduling, onClose, onSaved }: { item: ApprovalItem; now: Date; timeZone: string; scheduling: boolean; onClose: () => void; onSaved: (d: { id: string; subject: string; body: string }) => void }) {
  const router = useRouter();
  const toast = useHubToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'postpone'>('view');
  const subjectLine = item.lines.find((l) => l.label === 'Subject')?.value ?? '';
  const [subject, setSubject] = useState(subjectLine);
  const [body, setBody] = useState(item.text?.value ?? '');
  // Postpone: approve now, run later — at most 48 h ahead and before the card would expire (core checks both again).
  const latest = useMemo(() => new Date(Math.min(now.getTime() + 48 * 3_600_000, item.expiresAt.getTime() - 15 * 60_000)), [now, item.expiresAt]);
  const [runAt, setRunAt] = useState(() => localInput(new Date(Math.min(now.getTime() + 3_600_000, latest.getTime()))));
  const meta = agentMeta(item.agent);
  const waiting = item.status === 'proposed';
  const chip = STATUS_CHIP[item.status];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const details = [...item.lines.map((l) => `${l.label}: ${l.value}`), ...(item.text ? ['', item.text.value] : [])].join('\n');
  const tags = [
    item.recipients !== null ? `${item.recipients} recipient${item.recipients === 1 ? '' : 's'}` : null,
    ORIGIN_WORDS[item.origin],
    item.contactName,
  ].filter((t): t is string => Boolean(t));

  function run(work: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>, done: string) {
    setError(null);
    start(async () => {
      const r = await work();
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast(r.message ?? done);
      onClose();
      router.refresh();
    });
  }

  function approve(at: string | null) {
    run(async () => {
      const r = await approveProposedActionAction(item.id, at);
      if (!r.ok) return r;
      const status = r.card.status;
      if (status === 'failed') return { ok: false as const, error: r.card.error ?? 'It could not be done.' };
      return { ok: true as const, message: r.message ?? (status === 'scheduled' ? 'Approved for later' : 'Approved') };
    }, 'Approved');
  }

  return (
    <div role="presentation" className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="task-modal-title" className={s.modal}>
        <div className={s.modalHead}>
          <div className={s.modalHeadMain}>
            <span className={s.iconBox}>
              <span className={`${s.i} ${s.i18}`} aria-hidden="true">{meta.icon}</span>
            </span>
            <div className={s.meta}>
              <span className={s.agentName}>{meta.name}</span>
              <span className={`${s.chip} ${chip.tone}`}>{chip.label}</span>
              <span className={s.time}>{ago(rowTime(item), now, timeZone)}</span>
            </div>
          </div>
          <button type="button" aria-label="Close popup" className={s.iconBtn} onClick={onClose}>
            <span className={`${s.i} ${s.i18}`} aria-hidden="true">close</span>
          </button>
        </div>

        <div className={s.modalBody}>
          <div className={s.stack} style={{ gap: 4 }}>
            <h3 id="task-modal-title" className={s.modalTitle}>{item.title}</h3>
            <p className={s.modalSummary}>{waiting ? approvalSummary(item) : decidedSummary(item, timeZone)}</p>
          </div>

          <div className={s.detailBox}>
            <span className={s.kicker}>Full Details &amp; AI Draft</span>
            {mode === 'edit' ? (
              <div className={s.stackSm}>
                <label className={s.fieldLabel} htmlFor="hub-edit-subject">Subject</label>
                <input id="hub-edit-subject" className={s.field} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
                <label className={s.fieldLabel} htmlFor="hub-edit-body">Email</label>
                <textarea id="hub-edit-body" rows={8} className={s.field} value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
                <div className={s.editActions}>
                  <button type="button" className={`${s.btn} ${s.btnSm}`} onClick={() => setMode('view')} disabled={pending}>Cancel</button>
                  <button
                    type="button"
                    className={`${s.btnFill} ${s.btnBlue}`}
                    style={{ padding: '4px 12px' }}
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        const r = await editProposedEmailAction(item.id, subject, body);
                        if (r.ok) onSaved({ id: item.id, subject: subject.trim(), body: body.trim() });
                        return r;
                      }, 'Draft saved')
                    }
                  >
                    Save Draft
                  </button>
                </div>
              </div>
            ) : (
              <p className={s.details}>{details}</p>
            )}
            {mode === 'postpone' ? (
              <div className={s.stackSm}>
                <label className={s.fieldLabel} htmlFor="hub-postpone">Approve now, and do it at</label>
                <input
                  id="hub-postpone"
                  type="datetime-local"
                  className={s.field}
                  value={runAt}
                  min={localInput(new Date(now.getTime() + 5 * 60_000))}
                  max={localInput(latest)}
                  onChange={(e) => setRunAt(e.target.value)}
                />
                <div className={s.editActions}>
                  <button type="button" className={`${s.btn} ${s.btnSm}`} onClick={() => setMode('view')} disabled={pending}>Cancel</button>
                  <button
                    type="button"
                    className={`${s.btnFill} ${s.btnBlue}`}
                    style={{ padding: '4px 12px' }}
                    disabled={pending || !runAt}
                    onClick={() => approve(new Date(runAt).toISOString())}
                  >
                    Save Schedule
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {waiting && item.figures.length ? (
            <p className={s.notice}>Check every figure before you approve: {item.figures.join(' · ')}</p>
          ) : null}
          {item.notes.length ? (
            <ul className={s.stackSm}>
              {item.notes.map((n) => (
                <li key={n} className={s.rowText}>{n}</li>
              ))}
            </ul>
          ) : null}
          {tags.length ? (
            <div className={s.tags}>
              {tags.map((t) => (
                <span key={t} className={s.tag}>{t}</span>
              ))}
            </div>
          ) : null}
          {error ? <p role="alert" className={s.error}>{error}</p> : null}
        </div>

        {!waiting ? (
          <div className={s.modalFoot}>
            <span className={s.footNote}>
              {item.decidedAt ? `Decided ${longDay(item.decidedAt, timeZone)} at ${clock(item.decidedAt, timeZone)}` : 'Already decided'}
            </span>
            <div className={s.footActions}>
              <button type="button" className={s.btn} onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
        <div className={s.modalFoot}>
          <span className={s.footNote}>Review and choose an action</span>
          <div className={s.footActions}>
            <button type="button" className={`${s.btnFill} ${s.btnOk}`} disabled={pending || mode !== 'view'} onClick={() => approve(null)}>
              Approve
            </button>
            <button
              type="button"
              className={s.btn}
              disabled={pending || !item.editable}
              title={item.editable ? undefined : 'Only an email can be changed here. Open it in the assistant to change anything else.'}
              onClick={() => setMode('edit')}
            >
              Edit
            </button>
            <button
              type="button"
              className={s.btn}
              disabled={pending || !scheduling}
              title={scheduling ? undefined : 'Doing it later is not switched on for this agency yet.'}
              onClick={() => setMode('postpone')}
            >
              Postpone
            </button>
            <button type="button" className={`${s.btnFill} ${s.btnBad}`} disabled={pending} onClick={() => run(() => rejectProposedActionAction(item.id), 'Rejected')}>
              Reject
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
