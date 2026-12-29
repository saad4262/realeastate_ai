import Link from 'next/link';
import { listImports, mayCreateImport, type ImportKind } from '@repo/core/imports';
import { can } from '@repo/core/permissions';
import contactStyles from '@/components/contacts/contacts.module.css';
import { getConsoleDb } from '../../lib/db';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { UploadForm } from './upload-form';
import { SheetImport } from './sheet-import';
import { ListingImportFrame, importFrameStyles as f } from './import-frame';
import { PageHead } from '@/components/listings/stitch-ui';

const STATUS: Record<string, string> = {
  mapped: 'Waiting for columns to be matched',
  validating: 'Checking…',
  validated: 'Checked — ready to import',
  importing: 'Importing…',
  done: 'Done',
  failed: 'Stopped',
  cancelled: 'Cancelled',
};

/**
 * Import listings from a CSV (docs/adr/0029). Shared by the agency's
 * /live-listings/import and the agent's /listings/import; what each person may
 * do is can()'s, in packages/core.
 */
export async function ImportStart({ surface, kind = 'listings' }: { surface: 'agency' | 'agent'; kind?: ImportKind }) {
  const session = await requireConsoleAccess(surface);
  const contacts = kind === 'contacts';
  const base = contacts ? (surface === 'agency' ? '/customers/import' : '/my-contacts/import') : surface === 'agency' ? '/live-listings/import' : '/listings/import';
  const imports = await listImports(getConsoleDb(), session.actor, kind);
  const mayPublish = !contacts && can(session.actor, 'listing:publish', { type: 'listing', agencyId: session.actor.agencyId as string });
  const listingsBase = surface === 'agency' ? '/live-listings' : '/listings';
  if (!mayCreateImport(session.actor, kind)) {
    const denied = <p>You can look at contacts and listings, but not import them.</p>;
    return contacts ? (
      <div className={contactStyles.wrap}>{denied}</div>
    ) : (
      <ListingImportFrame base={listingsBase} here="IMPORT">
        {denied}
      </ListingImportFrame>
    );
  }
  const intro = (
    <>
      From a CSV or Excel file, or a Google Sheet, up to 5,000 rows. You match the columns, we check every row and show you each problem, and only then does anything get imported.
      {contacts
        ? ' Every row needs a name, email, phone and address; any other column is optional. Someone whose email is already a contact is not added twice: the row updates their profile. Marketing consent is never imported — record it on each contact when they agree.'
        : mayPublish
          ? ' Your import goes live (or as drafts, if you choose).'
          : ' Your listings arrive waiting for an owner or admin to approve them.'}{' '}
      <a href={contacts ? '/contacts-import-template.csv' : '/import-template.csv'} download>
        Download the template
      </a>{' '}
      {contacts ? '— name, email, phone and address, with example rows.' : '— it shows every column and example rows.'}
      {contacts ? null : (
        <>
          {' '}Uploading past sales? The{' '}
          <a href="/past-sales-template.csv" download>
            past sales template
          </a>{' '}
          needs only the address, the sold price and the date.
        </>
      )}
    </>
  );
  const body = (
    <>
      <section className={contactStyles.card} style={{ padding: '1rem' }}>
        <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>A CSV or Excel file</h2>
        <UploadForm base={base} mayPublish={mayPublish} kind={kind} />
      </section>
      <section className={contactStyles.card} style={{ padding: '1rem', marginTop: '1rem' }}>
        <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>A Google Sheet</h2>
        <SheetImport base={base} mayPublish={mayPublish} kind={kind} integrationsHref={surface === 'agency' ? '/settings/integrations' : '/my-integrations'} />
      </section>
      {imports.length ? (
        <section className={contactStyles.card} style={{ padding: '1rem', marginTop: '1rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>Earlier imports</h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.375rem' }}>
            {imports.map((i) => (
              <li key={i.id}>
                <Link href={`${base}/${i.id}`}>{i.fileName}</Link> — {i.totalRows.toLocaleString('en-AU')} rows · {STATUS[i.status] ?? i.status} ·{' '}
                {i.createdAt.toLocaleDateString('en-AU')}
                {i.mine ? '' : ' (someone else’s)'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
  if (!contacts) {
    return (
      <ListingImportFrame base={listingsBase} here="IMPORT">
        <PageHead icon="upload_file" title="Import listings" sub="Live Buy, Rent and Land listings, or years of past sales, from one file." />
        <p className={f.lead}>{intro}</p>
        <div>{body}</div>
      </ListingImportFrame>
    );
  }
  return (
    <div className={contactStyles.wrap}>
      <div className={contactStyles.head}>
        <div className={contactStyles.headText}>
          <h1 className={contactStyles.title}>Import contacts</h1>
          <p className={contactStyles.sub}>{intro}</p>
        </div>
      </div>
      {body}
    </div>
  );
}
