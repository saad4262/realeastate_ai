'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { hubAgent, type HubAgentKey, type HubPriority } from '@repo/core/live-hub/agents';
import { resolveOpportunityAction } from '@/lib/opportunity-actions';
import { resolveHubSignalAction } from '@/lib/live-hub-actions';
import { ago } from './format';
import { useHubToast } from './toast';
import s from './live-hub.module.css';

/**
 * "AI Recommendations" and their dialog: the person's open opportunities (ADR 0054). Same rows and dialog as the
 * approvals; the four buttons do what an opportunity can do — Done, Open, Ask the assistant, Dismiss. Nothing is
 * sent for the person from here.
 */

export type RecommendationItem = {
  id: string;
  agent: HubAgentKey;
  priority: HubPriority;
  label: string;
  title: string;
  detail: string;
  contactName: string | null;
  /** The page that shows it (the contact, the thread), or null. */
  openHref: string | null;
  /** The assistant's box with the question typed in — the person sends it. */
  askHref: string;
  listingHref: string | null;
  createdAt: Date;
};

const PRIORITY: Record<HubPriority, { label: string; tone: string }> = {
  high: { label: 'High priority', tone: s.toneBad! },
  medium: { label: 'Medium priority', tone: s.toneWarn! },
  low: { label: 'Low priority', tone: s.toneBlue! },
};

export function RecommendationRows({ items, now, timeZone, limit, emptyText }: { items: RecommendationItem[]; now: Date; timeZone: string; limit?: number; emptyText: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const shown = limit && !expanded ? items.slice(0, limit) : items;
  const hidden = limit ? items.length - limit : 0;
  const open = items.find((i) => i.id === openId) ?? null;
  return (
    <>
      <div className={s.panel}>
        {shown.length === 0 ? <p className={s.empty}>{emptyText}</p> : null}
        {shown.map((r) => {
          const meta = hubAgent(r.agent);
          const p = PRIORITY[r.priority];
          return (
            <article key={r.id} className={s.row}>
              <div className={s.rowMain}>
                <div className={s.meta}>
                  <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">{meta.icon}</span>
                  <span className={s.agentName}>{meta.name}</span>
                  <span className={`${s.chip} ${p.tone}`}>{p.label}</span>
                </div>
                <h3 className={s.rowTitle}>{r.title}</h3>
                {r.detail ? <p className={s.rowText}>{r.detail}</p> : null}
              </div>
              <button type="button" className={`${s.btn} ${s.stretch}`} onClick={() => setOpenId(r.id)}>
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
      {open ? <RecommendationDialog item={open} now={now} timeZone={timeZone} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

function RecommendationDialog({ item, now, timeZone, onClose }: { item: RecommendationItem; now: Date; timeZone: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useHubToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const meta = hubAgent(item.agent);
  const p = PRIORITY[item.priority];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function resolve(status: 'done' | 'dismissed') {
    setError(null);
    start(async () => {
      // A live interest signal or tip (ADR 0130 §7) is kept by the hub; a found opportunity by its own action.
      const r = item.id.startsWith('signal:') || item.id.startsWith('tip:') ? await resolveHubSignalAction(item.id, status) : await resolveOpportunityAction(item.id, status);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast(status === 'done' ? `Done: ${item.title}` : `Dismissed: ${item.title}`);
      onClose();
      router.refresh();
    });
  }

  const tags = [item.label, item.contactName].filter((t): t is string => Boolean(t));

  return (
    <div role="presentation" className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="rec-modal-title" className={s.modal}>
        <div className={s.modalHead}>
          <div className={s.modalHeadMain}>
            <span className={s.iconBox}>
              <span className={`${s.i} ${s.i18}`} aria-hidden="true">{meta.icon}</span>
            </span>
            <div className={s.meta}>
              <span className={s.agentName}>{meta.name}</span>
              <span className={`${s.chip} ${p.tone}`}>{p.label}</span>
              <span className={s.time}>{ago(item.createdAt, now, timeZone)}</span>
            </div>
          </div>
          <button type="button" aria-label="Close popup" className={s.iconBtn} onClick={onClose}>
            <span className={`${s.i} ${s.i18}`} aria-hidden="true">close</span>
          </button>
        </div>

        <div className={s.modalBody}>
          <div className={s.stack} style={{ gap: 4 }}>
            <h3 id="rec-modal-title" className={s.modalTitle}>{item.title}</h3>
            <p className={s.modalSummary}>Noticed from your contacts, emails and sales. Nothing is sent for you.</p>
          </div>
          <div className={s.detailBox}>
            <span className={s.kicker}>Full Details</span>
            <p className={s.details}>{item.detail || item.title}</p>
            {item.listingHref ? (
              <a href={item.listingHref} target="_blank" rel="noopener" className={s.link}>
                <span>The listing</span>
                <span className={`${s.i} ${s.i15}`} aria-hidden="true">open_in_new</span>
              </a>
            ) : null}
          </div>
          {tags.length ? (
            <div className={s.tags}>
              {tags.map((t) => (
                <span key={t} className={s.tag}>{t}</span>
              ))}
            </div>
          ) : null}
          {error ? <p role="alert" className={s.error}>{error}</p> : null}
        </div>

        <div className={s.modalFoot}>
          <span className={s.footNote}>Review and choose an action</span>
          <div className={s.footActions}>
            <button type="button" className={`${s.btnFill} ${s.btnOk}`} disabled={pending} onClick={() => resolve('done')}>
              Done
            </button>
            {item.openHref ? (
              <Link href={item.openHref} className={s.btn}>
                Open
              </Link>
            ) : null}
            <Link href={item.askHref} className={s.btn}>
              Ask the assistant
            </Link>
            <button type="button" className={`${s.btnFill} ${s.btnBad}`} disabled={pending} onClick={() => resolve('dismissed')}>
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
