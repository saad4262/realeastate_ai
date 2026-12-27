import { hubFontVars } from '@/components/live-hub/fonts';
import { ListingForm } from '@/components/listing-form';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { CrumbBar, PageHead } from './stitch-ui';
import s from './stitch.module.css';

/**
 * Add Listing, in the Stitch Listings chrome. The design has no add screen, so this is the workspace's own look
 * around the one listing form both surfaces share: Buy, Rent, Land, or a past sale (Already sold).
 */
export async function NewListingPage({ surface }: { surface: 'agency' | 'agent' }) {
  await requireConsoleAccess(surface);
  const base = surface === 'agency' ? '/live-listings' : '/listings';
  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`}>
      <CrumbBar base={base} here="NEW LISTING" />
      <div className={s.page} style={{ maxWidth: 1040 }}>
        <PageHead
          icon="add_home"
          title="Add Listing"
          sub={
            surface === 'agency'
              ? 'The property and the advertisement are stored separately, so re-listing the same address later keeps its history.'
              : 'You are recorded as the lead agent. It saves as a draft; submit it for approval and an owner or admin publishes it.'
          }
        />
        <ListingForm backHref={base} />
      </div>
    </div>
  );
}
