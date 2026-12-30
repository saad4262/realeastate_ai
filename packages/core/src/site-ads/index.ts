import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { platformAction, siteAd, type Db, type DbOrTx, type SiteAd } from '@repo/db';
import { mediaUrl } from '../media/media-url';
import { storageKeySchema } from '../media/storage-key';
import { can, type Actor } from '../permissions';

/**
 * The three ad slots beside /search and /sold results (ADR 0147). A platform admin sets them; the public site reads
 * the live ones. A slot with no live ad shows its placeholder.
 */

export const AD_SLOTS = [1, 2, 3] as const;

export class SiteAdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SiteAdError';
  }
}

const PLATFORM = { type: 'platform' } as const;

export const siteAdInputSchema = z
  .object({
    slot: z.coerce.number().int().min(1).max(AD_SLOTS.length),
    imageKey: storageKeySchema.refine((k) => k.startsWith('ads/'), 'Not an ad image').nullable(),
    // http(s) only: the link is an <a href> on the public site, so `javascript:` must never get in.
    linkUrl: z
      .string()
      .trim()
      .max(500)
      .refine(
        (u) => u === '' || /^https?:\/\/[^\s]+$/i.test(u),
        'The link must start with https://',
      )
      .transform((u) => u || null),
    alt: z.string().trim().max(120).default(''),
    live: z.boolean(),
  })
  .refine((a) => !a.live || (a.imageKey && a.linkUrl), {
    message: 'A live ad needs an image and a link',
    path: ['live'],
  });

export type SiteAdInput = z.input<typeof siteAdInputSchema>;
export type PublicSiteAd = { slot: number; imageUrl: string; href: string; alt: string };

/** The live ads, for the public site: one statement, no actor (they are public). */
export async function liveSiteAds(db: DbOrTx): Promise<PublicSiteAd[]> {
  const rows = await db
    .select()
    .from(siteAd)
    .where(eq(siteAd.live, true))
    .orderBy(asc(siteAd.slot));
  return rows.flatMap((r) => {
    const imageUrl = mediaUrl(r.imageKey);
    return imageUrl && r.linkUrl ? [{ slot: r.slot, imageUrl, href: r.linkUrl, alt: r.alt }] : [];
  });
}

/** Every slot as stored, for the admin page. */
export async function adminSiteAds(db: DbOrTx, admin: Actor): Promise<SiteAd[]> {
  if (!can(admin, 'platform:read', PLATFORM))
    throw new SiteAdError('Only a platform admin may see this');
  return db.select().from(siteAd).orderBy(asc(siteAd.slot));
}

/** Set one slot, recorded in platform_action. Returns the image key it replaced (to delete), or null. */
export async function saveSiteAd(
  db: Db,
  admin: Actor,
  input: unknown,
): Promise<{ replacedKey: string | null }> {
  if (!can(admin, 'platform:manage', PLATFORM))
    throw new SiteAdError('Only a platform admin may change the ads');
  const parsed = siteAdInputSchema.safeParse(input);
  if (!parsed.success) throw new SiteAdError(parsed.error.issues[0]?.message ?? 'Check the ad');
  const ad = parsed.data;
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ imageKey: siteAd.imageKey })
      .from(siteAd)
      .where(eq(siteAd.slot, ad.slot))
      .for('update');
    const values = {
      imageKey: ad.imageKey,
      linkUrl: ad.linkUrl,
      alt: ad.alt,
      live: ad.live,
      updatedAt: new Date(),
    };
    await tx
      .insert(siteAd)
      .values({ slot: ad.slot, ...values })
      .onConflictDoUpdate({ target: siteAd.slot, set: values });
    await tx
      .insert(platformAction)
      .values({
        adminUserId: admin.userId,
        agencyId: null,
        action: 'site_ad_saved',
        detail: { ...ad },
      });
    const old = before?.imageKey ?? null;
    return { replacedKey: old && old !== ad.imageKey ? old : null };
  });
}
