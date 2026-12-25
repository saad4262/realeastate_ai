'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { setHubPinsAction } from '@/lib/live-hub-actions';
import { useHubHref, useHubSurface } from './surface';
import { useHubToast } from './toast';
import s from './live-hub.module.css';

/**
 * LIVE HUB → Custom Dashboard: the person's dashboards as the design's rows, and the Shortlist that picks which ones
 * the Home shows. Figures live on each dashboard (View); this list names their widgets only.
 */

export type DashboardRow = { id: string; title: string; audience: string; widgetCount: number; widgets: string[]; created: string; pinned: boolean };

const MAX = 6;

export function DashboardsPage({ rows, chosen }: { rows: DashboardRow[]; chosen: boolean }) {
  const at = useHubHref();
  const [shortlist, setShortlist] = useState(false);
  const pinned = rows.filter((r) => r.pinned).length;
  return (
    <>
      <div className={s.pageHead}>
        <div className={s.pageHeadText}>
          <h1 className={s.h1}>Custom Dashboard</h1>
          <p className={s.sub}>All custom dashboards configured for you and your agency.</p>
        </div>
        <div className={s.headActions}>
          <span className={`${s.badge} ${s.toneOk}`}>{chosen ? `${pinned} on homepage` : `${rows.length} active`}</span>
          <button type="button" className={`${s.btnFill} ${s.btnPrimary} ${s.btnWithIcon}`} onClick={() => setShortlist(true)} disabled={rows.length === 0}>
            <span className={`${s.i} ${s.i16}`} aria-hidden="true">checklist</span>
            <span>Shortlist</span>
          </button>
        </div>
      </div>

      <section aria-label="Dashboards" className={s.panel}>
        {rows.length === 0 ? <p className={s.empty}>No dashboards yet. Build one in Projects and it appears here.</p> : null}
        {rows.map((d) => (
          <article key={d.id} className={s.row}>
            <div className={`${s.rowMain} ${s.rowMainLoose}`} style={{ flex: 1 }}>
              <div className={s.meta}>
                <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">dashboard</span>
                <h2 className={s.rowTitle}>{d.title}</h2>
                <span className={`${s.chip} ${s.toneOk}`}>{d.audience}</span>
                {d.pinned ? <span className={`${s.chip} ${s.toneBlue}`}>On homepage</span> : null}
              </div>
              <p className={`${s.rowTextVariant} ${s.truncate}`}>{d.widgets.join(' · ') || 'No widgets yet'}</p>
              <div className={s.facts}>
                <span>
                  Widgets: {d.widgetCount}
                </span>
                <span>·</span>
                <span>Shared with: {d.audience}</span>
                <span>·</span>
                <span>Created: {d.created}</span>
              </div>
            </div>
            <Link href={at(`/projects/${d.id}`)} className={`${s.btn} ${s.stretch}`}>
              <span className={`${s.i} ${s.i16} ${s.btnIcon}`} aria-hidden="true">visibility</span>
              <span>View</span>
            </Link>
          </article>
        ))}
      </section>

      {shortlist ? <ShortlistDialog rows={rows} onClose={() => setShortlist(false)} /> : null}
    </>
  );
}

function ShortlistDialog({ rows, onClose }: { rows: DashboardRow[]; onClose: () => void }) {
  const router = useRouter();
  const toast = useHubToast();
  const surface = useHubSurface();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(() => rows.filter((r) => r.pinned).map((r) => r.id));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX ? p : [...p, id]));
  }

  function save() {
    setError(null);
    start(async () => {
      const r = await setHubPinsAction(picked, surface);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast(picked.length ? 'Homepage shortlist updated' : 'Homepage shows your newest dashboards');
      onClose();
      router.refresh();
    });
  }

  return (
    <div role="presentation" className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="shortlist-title" className={`${s.modal} ${s.modalNarrow}`}>
        <div className={s.modalHead}>
          <div className={s.modalHeadMain}>
            <span className={s.iconBox}>
              <span className={`${s.i} ${s.i18}`} aria-hidden="true">checklist</span>
            </span>
            <div className={s.choiceText}>
              <h3 id="shortlist-title" className={s.modalTitleSm}>Shortlist for Homepage</h3>
              <p className={s.modalTitleSub}>Select which dashboards appear on your Home workspace.</p>
            </div>
          </div>
          <button type="button" aria-label="Close popup" className={s.iconBtn} onClick={onClose}>
            <span className={`${s.i} ${s.i18}`} aria-hidden="true">close</span>
          </button>
        </div>
        <div className={s.modalBody}>
          <div className={s.stackSm}>
            {rows.map((d) => {
              const on = picked.includes(d.id);
              return (
                <label key={d.id} className={s.choice}>
                  <span className={s.choiceMain}>
                    <input type="checkbox" className={s.check} checked={on} disabled={!on && picked.length >= MAX} onChange={() => toggle(d.id)} />
                    <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">dashboard</span>
                    <span className={s.choiceText}>
                      <span className={`${s.choiceTitle} ${s.truncate}`}>{d.title}</span>
                      <span className={`${s.choiceDesc} ${s.truncate}`}>{d.widgets.join(' · ') || 'No widgets yet'}</span>
                    </span>
                  </span>
                  <span className={`${s.chip} ${s.toneOk}`}>{d.audience}</span>
                </label>
              );
            })}
          </div>
          {error ? <p role="alert" className={s.error}>{error}</p> : null}
        </div>
        <div className={s.modalFoot}>
          <span className={s.time}>
            {picked.length} selected for homepage{picked.length >= MAX ? ` (the most is ${MAX})` : ''}
          </span>
          <div className={s.footActions}>
            <button type="button" className={s.btn} onClick={onClose} disabled={pending}>
              Cancel
            </button>
            <button type="button" className={`${s.btnFill} ${s.btnPrimary}`} onClick={save} disabled={pending}>
              Update
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
