import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { adminSiteAds, liveSiteAds, saveSiteAd, siteAdInputSchema, SiteAdError } from './index';

const ADMIN: Actor = { userId: '99999999-9999-4999-8999-999999999999', platformAdmin: true };
const OWNER: Actor = {
  userId: '00000000-0000-4000-8000-0000000000a1',
  agencyId: '00000000-0000-4000-8000-0000000000b1',
  membershipRole: 'owner',
};
const VIEW: Actor = { ...OWNER, platformAdmin: true, via: 'platform', viewerId: ADMIN.userId };
const KEY = 'ads/99999999-9999-4999-8999-999999999999/11111111-1111-4111-8111-111111111111.jpg';
const OLD = 'ads/99999999-9999-4999-8999-999999999999/22222222-2222-4222-8222-222222222222.png';
const AD = {
  slot: 2,
  imageKey: KEY,
  linkUrl: 'https://example.com/offer',
  alt: 'Offer',
  live: true,
};

/** A chainable fake: each awaited statement answers with the next rows; inserts are kept. */
function fakeDb(answers: unknown[][]) {
  const inserted: unknown[] = [];
  let statements = 0;
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where', 'orderBy', 'for', 'insert', 'onConflictDoUpdate'])
    chain[m] = () => chain;
  chain.values = (v: unknown) => (inserted.push(v), chain);
  chain.then = (res: (v: unknown) => unknown) => (
    statements++,
    Promise.resolve(answers.shift() ?? []).then(res)
  );
  chain.transaction = (fn: (tx: unknown) => unknown) => fn(chain);
  return { db: chain as unknown as Db, inserted, statements: () => statements };
}

/** A database that must not be touched. */
const untouched = new Proxy(
  {},
  {
    get: () => {
      throw new Error('must not touch the database');
    },
  },
) as Db;

describe('site ads (ADR 0147)', () => {
  it('takes only an ads/ image, an http(s) link, and a live ad needs both', () => {
    expect(siteAdInputSchema.safeParse(AD).success).toBe(true);
    expect(siteAdInputSchema.safeParse({ ...AD, slot: 4 }).success).toBe(false);
    expect(siteAdInputSchema.safeParse({ ...AD, linkUrl: 'javascript:alert(1)' }).success).toBe(
      false,
    );
    expect(
      siteAdInputSchema.safeParse({ ...AD, imageKey: KEY.replace('ads/', 'agents/') }).success,
    ).toBe(false);
    expect(siteAdInputSchema.safeParse({ ...AD, imageKey: null }).success).toBe(false);
    expect(siteAdInputSchema.safeParse({ ...AD, linkUrl: '' }).success).toBe(false);
    expect(
      siteAdInputSchema.parse({ ...AD, imageKey: null, linkUrl: '', live: false }),
    ).toMatchObject({ imageKey: null, linkUrl: null });
  });

  it('refuses anyone but the platform admin themself, before reading or writing', async () => {
    for (const who of [OWNER, VIEW, { userId: OWNER.userId }]) {
      await expect(saveSiteAd(untouched, who, AD)).rejects.toBeInstanceOf(SiteAdError);
      await expect(adminSiteAds(untouched, who)).rejects.toBeInstanceOf(SiteAdError);
    }
  });

  it('saves the slot and its platform_action in one transaction, and hands back the image it replaced', async () => {
    const f = fakeDb([[{ imageKey: OLD }]]);
    expect(await saveSiteAd(f.db, ADMIN, AD)).toEqual({ replacedKey: OLD });
    expect(f.inserted).toHaveLength(2);
    expect(f.inserted[1]).toMatchObject({
      adminUserId: ADMIN.userId,
      action: 'site_ad_saved',
      detail: { slot: 2, imageKey: KEY },
    });

    const same = fakeDb([[{ imageKey: KEY }]]);
    expect(await saveSiteAd(same.db, ADMIN, AD)).toEqual({ replacedKey: null });
  });

  it('the public read is one statement and drops a live row with no image or link', async () => {
    const f = fakeDb([
      [
        { slot: 1, imageKey: KEY, linkUrl: 'https://a.example', alt: 'A', live: true },
        { slot: 3, imageKey: null, linkUrl: null, alt: '', live: true },
      ],
    ]);
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
    const ads = await liveSiteAds(f.db);
    expect(f.statements()).toBe(1);
    expect(ads).toEqual([
      {
        slot: 1,
        imageUrl: expect.stringContaining(`/storage/v1/object/public/`),
        href: 'https://a.example',
        alt: 'A',
      },
    ]);
  });
});
