import { mediaUrl } from '@repo/core/media/url';
import { adminSiteAds, AD_SLOTS } from '@repo/core/site-ads';
import os from '@/components/admin/os.module.css';
import { SiteAdForm } from '@/components/admin/site-ad-form';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

/** The three ads beside the public site's /search and /sold results (ADR 0147). */
export default async function SiteAdsPage() {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'site-ads');
  const rows = await adminSiteAds(getConsoleDb(), admin);
  return (
    <div className={os.page}>
      <div className={os.pageHead}>
        <div>
          <div className={os.headCrumbs}>
            <span>LocalAgentHub Admin</span>
            <span aria-hidden>/</span>
            <span>Platform Management</span>
            <span aria-hidden>/</span>
            <span className={os.crumbHere}>Site Ads</span>
          </div>
          <h1 className={os.h1}>Site Ads</h1>
          <p className={os.lede}>
            The three ads beside every search and sold result on the public site. A slot that is not
            live shows its placeholder.
          </p>
        </div>
      </div>
      {AD_SLOTS.map((slot) => {
        const row = rows.find((r) => r.slot === slot);
        return (
          <SiteAdForm
            key={slot}
            slot={slot}
            initial={{
              imageKey: row?.imageKey ?? null,
              imageUrl: mediaUrl(row?.imageKey),
              linkUrl: row?.linkUrl ?? '',
              alt: row?.alt ?? '',
              live: row?.live ?? false,
            }}
          />
        );
      })}
    </div>
  );
}
