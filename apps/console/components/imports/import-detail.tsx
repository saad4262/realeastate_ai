'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONTACT_FIELD_LABELS, CONTACT_IMPORT_FIELDS, CONTACT_REQUIRED_FIELDS, FIELD_LABELS, IMPORT_FIELDS, REQUIRED_FIELDS } from '@repo/core/imports/columns-client';
import type { ImportReportRow, ImportView } from '@repo/core/imports';
import {
  cancelImportAction,
  continueImportAction,
  getImportAction,
  setMappingAction,
  startDryRunAction,
  startImportAction,
  reimportSheetAction,
} from '@/lib/import-actions';
import { useRouter } from 'next/navigation';
import { FolderPhotos, PhotoReport } from './folder-photos';

const STATUS: Record<string, string> = {
  mapped: 'Match the columns, then check the file',
  validating: 'Checking every row…',
  validated: 'Checked — review the report, then import',
  importing: 'Importing…',
  done: 'Done',
  failed: 'Stopped',
  cancelled: 'Cancelled',
};

const box: React.CSSProperties = { border: '1px solid var(--border-default)', borderRadius: '0.5rem', background: 'var(--surface-card)', padding: '1rem', marginTop: '1rem' };
const btn: React.CSSProperties = { padding: '0.5rem 1rem', borderRadius: '0.5rem', border: 0, background: 'var(--sapphire)', color: '#fff', fontWeight: 600, cursor: 'pointer' };
const ghost: React.CSSProperties = { padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid var(--border-default)', background: 'transparent', cursor: 'pointer' };

function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s} sec`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} sec` : `${m} min`;
}

type Phase = { label: string; done: number; total: number; unit: string };

/** Where the running step is, in rows (and photos while importing). Counts only — nothing is guessed. */
function phaseOf(view: ImportView): Phase | null {
  const c = view.counts;
  if (view.status === 'validating') {
    return { label: 'Checking rows', done: view.totalRows - c.pending, total: view.totalRows, unit: 'rows' };
  }
  if (view.status === 'importing') {
    const rowsDone = c.imported + c.updated + c.failed;
    const rowsTotal = rowsDone + c.valid + (view.updateDuplicates ? c.duplicate : 0);
    const photosTotal = c.photosDone + c.photosFailed + c.photosPending;
    const photosDone = c.photosDone + c.photosFailed;
    return { label: view.kind === 'contacts' ? 'Adding contacts' : 'Importing listings and photos', done: rowsDone + photosDone, total: rowsTotal + photosTotal, unit: 'steps' };
  }
  return null;
}

/**
 * Progress for a running check or import: a bar, "x of y", time so far and an
 * estimate of the time left. The estimate is the pace so far, so it appears
 * once something has finished and is only ever a guide.
 */
function RunProgress({ view }: { view: ImportView }) {
  const phase = phaseOf(view);
  const key = phase ? view.status : '';
  const started = useRef<{ key: string; at: number; done: number; best: number }>({ key: '', at: 0, done: 0, best: 0 });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!phase) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  if (!phase) return null;
  if (started.current.key !== key) started.current = { key, at: Date.now(), done: phase.done, best: 0 };
  const st = started.current;

  const pct = phase.total ? Math.min(100, Math.round((phase.done / phase.total) * 100)) : 0;
  st.best = Math.max(st.best, pct); // never move backwards when photos are counted late
  const elapsed = Math.max(0, (now - st.at) / 1000);
  const doneHere = phase.done - st.done;
  const left = phase.total - phase.done;
  const eta = doneHere > 0 && elapsed >= 2 && left > 0 ? (left / doneHere) * elapsed : null;

  return (
    <div style={{ marginTop: '0.75rem' }} role="status" aria-live="polite">
      <style>{`@keyframes import-stripes{from{background-position:0 0}to{background-position:2rem 0}}`}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', fontWeight: 600 }}>
        <span>{phase.label}…</span>
        <span>{st.best}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={st.best}
        style={{ height: '0.625rem', borderRadius: '999px', background: 'var(--border-default)', overflow: 'hidden', marginTop: '0.375rem' }}
      >
        <div
          style={{
            width: `${Math.max(st.best, 3)}%`,
            height: '100%',
            borderRadius: '999px',
            background: 'repeating-linear-gradient(45deg, var(--sapphire) 0 1rem, color-mix(in srgb, var(--sapphire) 78%, white) 1rem 2rem)',
            backgroundSize: '2rem 100%',
            animation: 'import-stripes 0.8s linear infinite',
            transition: 'width 0.4s ease',
          }}
        />
      </div>
      <p style={{ margin: '0.375rem 0 0', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
        {phase.done.toLocaleString('en-AU')} of {phase.total.toLocaleString('en-AU')} {phase.unit} · {fmtDuration(elapsed)} so far
        {eta !== null ? ` · about ${fmtDuration(eta)} left` : left > 0 ? ' · working out how long it will take…' : ''}
      </p>
      <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
        Keep this page open until it finishes. If you close it, nothing is lost: it carries on when the scheduler next runs, or when you open this import again.
      </p>
    </div>
  );
}

/**
 * One import (docs/adr/0029): match columns → check → report → import →
 * photos. While it runs, this page asks the server for one chunk after
 * another; closing it is fine — the cron tick carries on.
 */
/** `listingsHref` is where "done" leads — the listings page, or the contacts directory for a contacts import. */
/** `framed`: inside the Stitch Listings frame, which already gives the page its margins. */
export function ImportDetail({ id, listingsHref, framed = false }: { id: string; listingsHref: string; framed?: boolean }) {
  const router = useRouter();
  const [view, setView] = useState<ImportView | null>(null);
  const [problems, setProblems] = useState<ImportReportRow[]>([]);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [update, setUpdate] = useState(false);
  /** ADR 0056 step 2: off until the uploader ticks it — it sends failing rows' details to the model. */
  const [aiClean, setAiClean] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const driving = useRef(false);

  const load = useCallback(async () => {
    const r = await getImportAction(id);
    if (!r.ok) return setError(r.error);
    setView(r.view);
    setProblems(r.problems);
    setAiAvailable(r.aiAvailable);
    setMapping((m) => (Object.keys(m).length ? m : (r.view.mapping as Record<string, number | null>)));
  }, [id]);

  const drive = useCallback(async () => {
    if (driving.current) return;
    driving.current = true;
    try {
      for (;;) {
        const r = await continueImportAction(id);
        if (!r.ok) {
          setError(r.error);
          break;
        }
        await load();
        if (!['validating', 'importing'].includes(r.status)) break;
        if (r.busy) await new Promise((res) => setTimeout(res, 3000));
      }
    } finally {
      driving.current = false;
    }
  }, [id, load]);

  useEffect(() => {
    void load().then(() => undefined);
  }, [load]);
  const running = !!view && view.mayRun && ['validating', 'importing'].includes(view.status);
  useEffect(() => {
    if (running) void drive();
  }, [running, drive]);

  if (!view) return <p>{error ?? 'Loading…'}</p>;
  const c = view.counts;
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    const r = await fn();
    if (!r.ok) setError(r.error ?? 'That did not work');
    await load();
  };

  return (
    <div style={framed ? undefined : { padding: '1.5rem', maxWidth: '72rem' }}>
      <h1 style={{ margin: 0, font: '700 1.375rem/1.2 var(--font-display)' }}>{view.fileName}</h1>
      <p style={{ color: 'var(--text-secondary)' }}>
        {view.totalRows.toLocaleString('en-AU')} rows · {STATUS[view.status]}
        {view.kind === 'contacts'
          ? ' · contacts (no marketing consent is imported)'
          : ` · imported as ${view.mode === 'pending' ? 'waiting for approval' : view.mode === 'draft' ? 'drafts' : 'in the file (live, sold…)'}`}
      </p>
      {error ? <p role="alert" style={{ color: 'var(--rose)' }}>{error}</p> : null}

      {view.status === 'mapped' && view.mayRun ? (
        <section style={box}>
          <h2 style={{ marginTop: 0, fontSize: '1rem' }}>Match the columns</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            For each of our fields, pick the column in your file.{' '}
            {view.kind === 'contacts' ? 'Every row needs a name (full, or first and last), an email, a phone and an address; a row without them is shown as a problem and not imported. An address in one column is fine. Everything else is optional.' : 'Fields marked * are required.'}
          </p>
          {view.aiMapped.length ? (
            <p role="note" style={{ fontSize: '0.875rem', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', background: 'var(--surface-subtle, rgba(127,127,127,0.08))' }}>
              ✦ AI matched {view.aiMapped.length} {view.aiMapped.length === 1 ? 'field' : 'fields'} your headings did not name. They are marked below — check them
              before you run the check. (Only the headings and the shape of a few values were sent, never anyone&rsquo;s details.)
            </p>
          ) : null}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(16rem, 1fr))', gap: '0.5rem' }}>
            {(view.kind === 'contacts'
              ? CONTACT_IMPORT_FIELDS.map((f) => ({ f: f as string, label: CONTACT_FIELD_LABELS[f], required: CONTACT_REQUIRED_FIELDS.includes(f) }))
              : IMPORT_FIELDS.map((f) => ({ f: f as string, label: FIELD_LABELS[f], required: REQUIRED_FIELDS.includes(f) }))
            ).map(({ f, label, required }) => (
              <label key={f} style={{ display: 'grid', fontSize: '0.8125rem' }}>
                <span>
                  {label}
                  {required ? ' *' : ''}
                  {view.aiMapped.includes(f) ? (
                    <span title="Suggested by AI — check it" style={{ marginLeft: '0.35rem', color: 'var(--sapphire)', fontWeight: 600 }}>
                      ✦ AI
                    </span>
                  ) : null}
                </span>
                <select value={mapping[f] ?? ''} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value === '' ? null : Number(e.target.value) })}>
                  <option value="">— not in my file —</option>
                  {view.headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h || `Column ${i + 1}`}
                      {view.sample[0]?.[i] ? ` (e.g. ${String(view.sample[0][i]).slice(0, 30)})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div style={{ marginTop: '1rem', overflowX: 'auto' }}>
            <table style={{ fontSize: '0.75rem', borderCollapse: 'collapse' }}>
              <thead>
                <tr>{view.headers.map((h, i) => <th key={i} style={{ textAlign: 'left', padding: '0.25rem 0.5rem', borderBottom: '1px solid var(--border-default)' }}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {view.sample.slice(0, 20).map((r, i) => (
                  <tr key={i}>{view.headers.map((_, j) => <td key={j} style={{ padding: '0.25rem 0.5rem', whiteSpace: 'nowrap', maxWidth: '14rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r[j]}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.kind === 'contacts' && aiAvailable ? (
            <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', marginTop: '1rem', fontSize: '0.875rem', maxWidth: '44rem' }}>
              <input type="checkbox" checked={aiClean} onChange={(e) => setAiClean(e.target.checked)} style={{ marginTop: '0.2rem' }} />
              <span>
                Let AI suggest fixes for rows that fail the check — a phone written oddly, &ldquo;SMITH, Jane&rdquo;, an email with spaces.
                <span style={{ display: 'block', color: 'var(--text-secondary)' }}>
                  Only those rows&rsquo; matched fields are sent to Anthropic. A fix is kept only if it comes from what the row already says, and
                  every one is listed below for you to check.
                </span>
              </span>
            </label>
          ) : null}
          <button type="button" style={{ ...btn, marginTop: '1rem' }} onClick={() => act(async () => {
            const m = await setMappingAction(id, mapping);
            if (!m.ok) return m;
            return startDryRunAction(id, view.kind === 'contacts' && aiAvailable && aiClean);
          })}>
            Check every row (nothing is imported yet)
          </button>
        </section>
      ) : null}

      <section style={box}>
        <h2 style={{ marginTop: 0, fontSize: '1rem' }}>Rows</h2>
        <p style={{ margin: 0, fontSize: '0.875rem' }}>
          {c.pending ? `${c.pending} still to check · ` : ''}
          {view.kind === 'contacts' ? (
            // ADR 0084: a person the agency already has is not a duplicate to skip — the row updates their profile.
            <>{c.valid} ready · {c.error} with problems · {c.imported} added · {c.updated} updated a profile you already had · {c.failed} failed</>
          ) : (
            <>
              {c.valid} ready · {c.error} with problems · {c.duplicate} duplicates (skipped{view.updateDuplicates ? ', updated' : ''}) ·{' '}
              {c.imported} imported · {c.updated} updated · {c.failed} failed
            </>
          )}
          {c.photosDone + c.photosFailed + c.photosPending + c.photosLocal
            ? ` · photos: ${c.photosDone} in, ${c.photosFailed} failed, ${c.photosPending} to go${c.photosLocal ? `, ${c.photosLocal} on your computer` : ''}`
            : ''}
        </p>
        <RunProgress view={view} />
        {view.aiClean && ['validated', 'importing', 'done'].includes(view.status) ? (
          <p role="note" style={{ margin: '0.5rem 0 0', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            ✦ AI fixes were on: rows it changed say &ldquo;Fixed by AI&rdquo; in Rows to look at — check them before you import.
          </p>
        ) : null}
        {view.status === 'validated' && view.mayRun ? (
          <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.5rem', justifyItems: 'start' }}>
            {view.mayUpdateDuplicates && c.duplicate ? (
              <label style={{ fontSize: '0.875rem' }}>
                <input type="checkbox" checked={update} onChange={(e) => setUpdate(e.target.checked)} /> Update from file: rows that match one of your active listings update that listing instead of being skipped (owners and admins only)
              </label>
            ) : null}
            <button type="button" style={btn} disabled={!c.valid && !(update && c.duplicate)} onClick={() => act(() => startImportAction(id, update))}>
              {view.kind === 'contacts'
                ? `Add ${c.valid} ${c.valid === 1 ? 'row' : 'rows'} — people you already have get what is missing, nothing is overwritten`
                : `Import ${c.valid} ${c.valid === 1 ? 'listing' : 'listings'}${update && c.duplicate ? ` and update ${c.duplicate}` : ''}`}
            </button>
          </div>
        ) : null}
        {view.status === 'done' ? (
          <p style={{ marginTop: '0.75rem' }}>
            Finished. <Link href={listingsHref}>{view.kind === 'contacts' ? 'Open your contacts' : 'Open your listings'}</Link>
            {view.kind !== 'contacts' && view.mode === 'pending' ? ' — they are waiting for an owner or admin to approve them.' : '.'}
          </p>
        ) : null}
        <p style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <a href={`/api/imports/${id}/report`}>Download the full row report (CSV)</a>
          {view.source === 'sheet' && view.sheet && view.mayRun && ['done', 'failed', 'cancelled', 'validated', 'mapped'].includes(view.status) ? (
            <button
              type="button"
              style={ghost}
              onClick={async () => {
                setError(null);
                const r = await reimportSheetAction(id);
                if (!r.ok) setError(r.error);
                else router.push(`${listingsHref}/import/${r.id}`);
              }}
            >
              Read “{view.sheet.tab}” again as a new import
            </button>
          ) : null}
          {view.mayCancel && ['mapped', 'validating', 'validated', 'importing'].includes(view.status) ? (
            <button type="button" style={ghost} onClick={() => confirm('Cancel this import? Rows already imported stay.') && act(() => cancelImportAction(id))}>
              Cancel import
            </button>
          ) : null}
        </p>
      </section>

      {view.kind === 'listings' && ['validated', 'importing', 'done'].includes(view.status) ? (
        <>
          {view.mayRun ? <FolderPhotos id={id} view={view} onChanged={load} /> : null}
          <PhotoReport id={id} view={view} />
        </>
      ) : null}

      {problems.length ? (
        <section style={box}>
          <h2 style={{ marginTop: 0, fontSize: '1rem' }}>Rows to look at ({problems.length}{problems.length === 500 ? '+' : ''})</h2>
          <table style={{ width: '100%', fontSize: '0.8125rem', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Row</th>
                <th style={{ textAlign: 'left' }}>Status</th>
                <th style={{ textAlign: 'left' }}>What to fix / note</th>
              </tr>
            </thead>
            <tbody>
              {problems.map((p) => (
                <tr key={p.rowNumber} style={{ borderTop: '1px solid var(--border-default)' }}>
                  <td style={{ padding: '0.25rem 0.5rem' }}>{p.rowNumber}</td>
                  <td style={{ padding: '0.25rem 0.5rem' }}>{p.status}</td>
                  <td style={{ padding: '0.25rem 0.5rem' }}>
                    {[...p.errors, ...p.warnings].map((e, i) => (
                      <div key={i}>
                        <strong>{e.column}</strong> {e.message}
                      </div>
                    ))}
                    {p.photos.filter((x) => x.status === 'failed').map((x, i) => (
                      <div key={`p${i}`}>Photo {(x.url ?? x.path ?? '').slice(0, 60)} — {x.error}</div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
