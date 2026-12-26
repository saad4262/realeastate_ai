import type { Metadata } from 'next';
import { SubmitButton } from '@repo/ui';
import { can } from '@repo/core/permissions';
import { getMetaDestination } from '@repo/core/adtech';
import styles from '@/components/contacts/contacts.module.css';
import { getConsoleDb } from '@/lib/db';
import { saveMetaCapiAction } from '@/lib/adtech-actions';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const metadata: Metadata = { title: 'Ad audiences' };

/**
 * Settings → Ad audiences (ADR 0116): the agency's own Meta Conversions API and its Google Customer Match file. Only
 * contacts who recorded ad-audience consent are ever sent, hashed. Owners and admins.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { actor } = await requireConsoleAccess('agency');
  const sp = await searchParams;
  if (!actor.agencyId || !can(actor, 'adtech:manage', { type: 'adtech', agencyId: actor.agencyId })) {
    return <div className={styles.wrap}><h1 className={styles.title}>Ad audiences</h1><p className={styles.sub}>Only the agency’s owners and admins set these up.</p></div>;
  }
  const meta = await getMetaDestination(getConsoleDb(), actor);
  return (
    <div className={styles.wrap}>
      <div className={styles.headText}>
        <h1 className={styles.title}>Ad audiences</h1>
        <p className={styles.sub}>
          Show your Facebook, Instagram and Google ads to the people who already enquired — only those who agreed to it.
          Record that agreement on the contact (Ad audiences). Their email and phone leave hashed (SHA-256), never in
          plain text, never with a name, message or address.
        </p>
      </div>
      {sp.ok === 'saved' ? <p role="status" className={styles.sub}>Saved. New leads from consenting contacts go to Meta within 10 minutes.</p> : null}
      {sp.error ? <p role="alert" className={styles.sub} style={{ color: 'var(--rose)' }}>{sp.error}</p> : null}

      <section className={styles.card} aria-labelledby="meta-capi">
        <div className={styles.section} style={{ borderTop: 0 }}>
          <h2 id="meta-capi" className={styles.sectionTitle}>Meta Conversions API</h2>
          <p className={styles.sub}>From your Events Manager: the dataset (pixel) ID, and an access token from Settings → Conversions API → Generate access token. Each lead from a consenting contact is sent once as a “Lead”, up to 6 days after it came in.</p>
          {meta ? <p className={styles.sub}>Sent {meta.sent}, refused {meta.refused}{meta.lastError ? ` — last refusal: ${meta.lastError}` : ''}.</p> : null}
          <form action={saveMetaCapiAction} style={{ display: 'grid', gap: '0.5rem', maxWidth: '32rem' }}>
            <label>Dataset (pixel) ID <input name="datasetId" required inputMode="numeric" defaultValue={meta?.datasetId ?? ''} /></label>
            <label>Access token {meta ? '(leave empty to keep the one saved)' : ''} <input name="accessToken" type="password" autoComplete="off" required={!meta} /></label>
            <label>Test event code (optional: events show under Test events and do not count) <input name="testEventCode" defaultValue={meta?.testEventCode ?? ''} /></label>
            <label><input type="checkbox" name="enabled" defaultChecked={meta?.enabled ?? true} /> Send</label>
            <SubmitButton className={styles.btn} pending="Saving…">Save</SubmitButton>
          </form>
        </div>
      </section>

      <section className={styles.card} aria-labelledby="google-cm">
        <div className={styles.section} style={{ borderTop: 0 }}>
          <h2 id="google-cm" className={styles.sectionTitle}>Google Customer Match</h2>
          <p className={styles.sub}>
            A file of your consenting contacts’ hashed emails and phones, in Google’s format. In Google Ads: Tools → Audience manager →
            Customer list → upload it, and confirm it was collected under Google’s Customer Match policies. Download asks for the
            emailed code, like every export, and is recorded in the audit log.
          </p>
          <p><a className={styles.btn} href="/api/ad-audience/google">Download for Google Ads</a></p>
        </div>
      </section>
    </div>
  );
}
