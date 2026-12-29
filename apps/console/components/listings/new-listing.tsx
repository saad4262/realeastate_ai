import Link from 'next/link';
import { mayCreateImport } from '@repo/core/imports';
import { hubFontVars } from '@/components/live-hub/fonts';
import { ListingForm } from '@/components/listing-form';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { CrumbBar, Icon, PageHead } from './stitch-ui';
import s from './stitch.module.css';

/**
 * Add Listing, in the Stitch Listings chrome. The design has no add screen, so this is the workspace's own layout
 * (the form, and a rail beside it) around the one listing form both surfaces share: Buy, Rent, Land, or a past sale
 * (Already sold). The rail says what saving does and where bulk imports go; it shows no figures.
 */
export async function NewListingPage({ surface }: { surface: 'agency' | 'agent' }) {
  const session = await requireConsoleAccess(surface);
  const base = surface === 'agency' ? '/live-listings' : '/listings';
  const mayImport = mayCreateImport(session.actor, 'listings');
  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`}>
      <CrumbBar base={base} here="NEW LISTING" />
      <div className={s.page}>
        <PageHead
          icon="add_home"
          title="Add Listing"
          sub={
            surface === 'agency'
              ? 'The property and the advertisement are stored separately, so re-listing the same address later keeps its history.'
              : 'You are recorded as the lead agent. It saves as a draft; submit it for approval and an owner or admin publishes it.'
          }
        />
        <div className={s.split}>
          <div className={s.main}>
            <ListingForm backHref={base} />
          </div>
          <aside aria-label="About adding a listing" className={s.rail}>
            <div className={`${s.railCard} ${s.railCardTall}`}>
              <div className={s.railTitle}>
                <Icon name="info" size={17} />
                <h2 className={s.cardTitle}>What saving does</h2>
              </div>
              <p className={s.railText}>
                {surface === 'agency'
                  ? 'Buy, Rent and Land save as a draft: nothing reaches the public site until it is published, from the listing’s header or All Listings.'
                  : 'Buy, Rent and Land save as a draft with you as the lead agent. Submit it for approval and an owner or admin publishes it.'}
              </p>
              <p className={s.railText}>Photos, inspection times and the auction are added on the listing’s workspace once it is saved.</p>
              <p className={s.railText}>Already sold records a past sale for the address’s history. It is never advertised.</p>
            </div>
            {mayImport ? (
              <div className={`${s.railCard} ${s.railCardTall}`}>
                <div className={s.railTitle}>
                  <Icon name="upload_file" size={17} />
                  <h2 className={s.cardTitle}>Many listings at once?</h2>
                </div>
                <p className={s.railText}>Import a CSV, Excel file or Google Sheet of up to 5,000 rows: live listings, or years of past sales.</p>
                <div className={s.railLinks}>
                  <Link href={`${base}/import`} className={s.railLink}>
                    <span>Import listings</span>
                    <span className={s.railLinkGo}>Import →</span>
                  </Link>
                  <a href="/import-template.csv" download className={s.railLink}>
                    <span>Listings template</span>
                    <span className={s.railLinkGo}>CSV ↓</span>
                  </a>
                  <a href="/past-sales-template.csv" download className={s.railLink}>
                    <span>Past sales template</span>
                    <span className={s.railLinkGo}>CSV ↓</span>
                  </a>
                </div>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
