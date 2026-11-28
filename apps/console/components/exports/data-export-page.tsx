import type { Actor } from '@repo/core/permissions';
import { CODE_MINUTES, EXPORT_KEEP_HOURS, exportCodeState, listMyExports, safeExportNext, WINDOW_MINUTES, type ExportCodeState, type ExportView } from '@repo/core/exports';
import { agencyTimeZone } from '@repo/core/widgets';
import contactStyles from '@/components/contacts/contacts.module.css';
import { getConsoleDb } from '../../lib/db';
import { requestExportAction, sendExportCodeAction, verifyExportCodeAction } from '../../lib/export-actions';
import { SubmitButton } from './submit-button';
import styles from './data-export.module.css';

const STATUS: Record<string, string> = { queued: 'Waiting to start', building: 'Being prepared', ready: 'Ready', failed: 'Failed', expired: 'Deleted' };
const size = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
/** `/api/exports/contacts?…` → "Customers": what the member was downloading before the code was asked for. */
const DATASET_LABEL: Record<string, string> = { contacts: 'customers', listings: 'listings', leads: 'leads', appointments: 'calendar', deals: 'pipeline', notes: 'notes' };

/**
 * "Download your data" (ADR 0104 phase 3, ADR 0108), the same page on both consoles: confirm with an emailed code,
 * prepare the backup, then how to keep it in a cloud folder and open it offline. Only the member's own exports are
 * listed, and each part is signed on click by /api/exports/full — never a stored link.
 */
export async function DataExportPage({ actor, page, error, next }: { actor: Actor; page: '/settings/data' | '/my-data'; error?: string; next?: string }) {
  const db = getConsoleDb();
  const [exports, timeZone, code]: [ExportView[], string, ExportCodeState] = await Promise.all([
    listMyExports(db, actor),
    actor.agencyId ? agencyTimeZone(db, actor.agencyId) : Promise.resolve('Australia/Sydney'),
    exportCodeState(db, actor),
  ]);
  const busy = exports.some((e) => e.status === 'queued' || e.status === 'building');
  const when = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone });
  const clock = new Intl.DateTimeFormat('en-AU', { timeStyle: 'short', timeZone });
  const open = code.windowEnds !== null;
  const resume = safeExportNext(next);
  const resumeLabel = resume ? (DATASET_LABEL[/^\/api\/exports\/([a-z]+)/.exec(resume)![1]!] ?? 'data') : null;

  return (
    <div className={contactStyles.wrap}>
      <div className={contactStyles.head}>
        <div className={contactStyles.headText}>
          <h1 className={contactStyles.title}>Download your data</h1>
          <p className={contactStyles.sub}>
            A complete copy of everything you can see in the console, from your first record to the moment you ask: spreadsheets (CSV), the real
            photos and documents, and an offline viewer that opens it all without internet. Only you can download it.
          </p>
        </div>
      </div>

      {resume && open ? (
        <div className={styles.resume} role="status">
          <span>Code accepted. Your {resumeLabel} CSV is ready to download.</span>
          <a className={contactStyles.btn} href={resume}>
            Download {resumeLabel} CSV
          </a>
        </div>
      ) : resume ? (
        <div className={styles.resume}>Confirm it is you with the emailed code below, then your {resumeLabel} CSV downloads from here.</div>
      ) : null}
      {error ? (
        <p role="alert" className={contactStyles.error}>
          {error}
        </p>
      ) : null}

      <div className={styles.steps}>
        <section className={styles.step} aria-labelledby="step-code">
          <div className={styles.stepHead}>
            <span className={`${styles.stepNum} ${open ? styles.stepDone : ''}`} aria-hidden>
              {open ? '✓' : '1'}
            </span>
            <h2 id="step-code" className={styles.stepTitle}>
              Confirm it is you
            </h2>
          </div>
          {open ? (
            <p className={styles.ok}>
              <span className={styles.okDot} aria-hidden />
              Confirmed. Downloads are open until {clock.format(code.windowEnds!)}.
            </p>
          ) : code.codePending ? (
            <>
              <p className={styles.stepBody}>
                We emailed a 6-digit code to <strong>{code.email}</strong>. It works once, for {CODE_MINUTES} minutes.
              </p>
              <form action={verifyExportCodeAction.bind(null, page, resume)} className={styles.codeForm}>
                <label htmlFor="export-code" className="sr-only">
                  Code from the email
                </label>
                <input
                  id="export-code"
                  name="code"
                  className={styles.code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]{6,7}"
                  maxLength={7}
                  placeholder="000000"
                  required
                  autoFocus
                />
                <SubmitButton className={contactStyles.btn} pending="Checking…">
                  Confirm
                </SubmitButton>
              </form>
              <form action={sendExportCodeAction.bind(null, page, resume)}>
                <SubmitButton className={styles.linkish} pending="Sending…">
                  Send a new code
                </SubmitButton>
              </form>
            </>
          ) : (
            <>
              <p className={styles.stepBody}>
                We will email a 6-digit code to <strong>{code.email ?? 'your address'}</strong>. Once you enter it, downloads stay open for{' '}
                {WINDOW_MINUTES} minutes.
              </p>
              <form action={sendExportCodeAction.bind(null, page, resume)}>
                <SubmitButton className={contactStyles.btn} pending="Sending…">
                  Email me a code
                </SubmitButton>
              </form>
            </>
          )}
        </section>

        <section className={styles.step} aria-labelledby="step-backup">
          <div className={styles.stepHead}>
            <span className={styles.stepNum} aria-hidden>
              2
            </span>
            <h2 id="step-backup" className={styles.stepTitle}>
              Prepare your backup
            </h2>
          </div>
          <p className={styles.stepBody}>
            One package: customers, listings, leads and enquiries, deals and commission, appointments, notes, activity, texts, calls, emails,
            and more, as spreadsheets, with <code>viewer.html</code>. We email you when it is ready; the files are kept for {EXPORT_KEEP_HOURS}{' '}
            hours, then deleted.
          </p>
          <form action={requestExportAction.bind(null, page)}>
            <SubmitButton className={contactStyles.btn} pending="Starting…" disabled={busy || !open}>
              {busy ? 'Being prepared…' : 'Prepare backup'}
            </SubmitButton>
          </form>
          {!open && !busy ? <p className={styles.caution}>Confirm it is you first (step 1).</p> : null}
        </section>
      </div>

      <div className={contactStyles.card}>
        {exports.length === 0 ? (
          <p className={`${contactStyles.empty} ${contactStyles.muted}`}>No backups yet.</p>
        ) : (
          <table className={contactStyles.table}>
            <thead>
              <tr>
                <th scope="col">Asked for</th>
                <th scope="col">Status</th>
                <th scope="col">Files</th>
              </tr>
            </thead>
            <tbody>
              {exports.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <time dateTime={e.createdAt.toISOString()}>{when.format(e.createdAt)}</time>
                  </td>
                  <td>
                    <span>{STATUS[e.status] ?? e.status}</span>
                    {e.status === 'building' || e.status === 'queued' ? ` (${e.progress}%)` : ''}
                    {e.status === 'ready' && e.expiresAt ? <div className={contactStyles.muted}>Kept until {when.format(e.expiresAt)}</div> : null}
                    {e.status === 'failed' && e.error ? <div className={contactStyles.muted}>{e.error}</div> : null}
                  </td>
                  <td>
                    {e.status === 'ready' ? (
                      <div className={styles.files}>
                        {e.parts.map((p) => (
                          <div key={p.name}>
                            <a href={`/api/exports/full/${e.id}/${encodeURIComponent(p.name)}`}>{p.name}</a> <span className={contactStyles.muted}>{size(p.bytes)}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={styles.guides}>
        <section className={styles.guide} aria-labelledby="guide-drive">
          <h2 id="guide-drive" className={styles.guideTitle}>
            Keep it in Google Drive, OneDrive or Dropbox
          </h2>
          <ol>
            <li>Download every file of one backup.</li>
            <li>Extract them into one place (Windows: right-click, Extract All; Mac: double-click). They make one folder.</li>
            <li>Drag that folder into your cloud drive. Open any CSV with Google Sheets or Excel.</li>
          </ol>
        </section>
        <section className={styles.guide} aria-labelledby="guide-offline">
          <h2 id="guide-offline" className={styles.guideTitle}>
            Open it without internet
          </h2>
          <ol>
            <li>
              Double-click <code>viewer.html</code> in the extracted folder.
            </li>
            <li>Choose the backup .zip (and the photos zips), or the extracted folder.</li>
            <li>Browse customers and their history, listings, deals and the calendar. Read-only; nothing is uploaded.</li>
          </ol>
          <p className={styles.caution}>
            <a href="/api/exports/viewer" download>
              Download the viewer only
            </a>{' '}
            (for a backup you already have).
          </p>
        </section>
      </div>
      <p className={styles.caution}>
        A backup holds your customers&apos; details. Keep it on a computer with disk encryption (BitLocker or FileVault) or in a private cloud
        folder, and delete old copies you no longer need.
      </p>
    </div>
  );
}
