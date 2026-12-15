import { z } from 'zod';
import type { SocialPostMedia } from '@repo/db/schema';

/**
 * ADR 0117: what a social post may hold, per platform. Pure — the composer (a client component) imports it to say
 * what is wrong before anyone presses Publish, and the server asks the same `postProblems` again before it approves.
 * Limits are the platforms' own (2026-12-15), narrowed where this version does less than the platform could.
 */

export const SOCIAL_POST_PLATFORMS = ['facebook', 'instagram', 'linkedin', 'tiktok'] as const;
export type SocialPostPlatform = (typeof SOCIAL_POST_PLATFORMS)[number];

export const PLATFORM_LABEL: Record<SocialPostPlatform, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok' };

export const SOCIAL_POST_STATUSES = ['draft', 'scheduled', 'publishing', 'published', 'failed'] as const;
export type SocialPostStatus = (typeof SOCIAL_POST_STATUSES)[number];

const MB = 1024 * 1024;

/** JPEG only: Instagram takes nothing else, and one rule for every platform is one rule to explain. */
export const SOCIAL_MEDIA_TYPES: Record<string, { kind: 'image' | 'video'; ext: string; maxBytes: number }> = {
  'image/jpeg': { kind: 'image', ext: 'jpg', maxBytes: 8 * MB },
  'video/mp4': { kind: 'video', ext: 'mp4', maxBytes: 200 * MB },
  'video/quicktime': { kind: 'video', ext: 'mov', maxBytes: 200 * MB },
};
export const SOCIAL_MEDIA_ACCEPT = Object.keys(SOCIAL_MEDIA_TYPES).join(',');
export const MAX_SOCIAL_PHOTOS = 10;
/** LinkedIn's commentary is the shortest of the text-first platforms; Instagram and TikTok are lower still, below. */
export const MAX_CAPTION = 3000;
const CAPTION_LIMIT: Partial<Record<SocialPostPlatform, number>> = { instagram: 2200, tiktok: 2200 };
const INSTAGRAM_HASHTAGS = 30;

/** TikTok's privacy levels (creator_info decides which this account may use). */
export const TIKTOK_PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'] as const;
export const TIKTOK_PRIVACY_LABEL: Record<(typeof TIKTOK_PRIVACY)[number], string> = {
  PUBLIC_TO_EVERYONE: 'Everyone',
  MUTUAL_FOLLOW_FRIENDS: 'Friends',
  FOLLOWER_OF_CREATOR: 'Followers',
  SELF_ONLY: 'Only me',
};

/**
 * What the person chose for TikTok (its content sharing guidelines: privacy picked with no default, interactions off
 * until switched on, the commercial-content disclosure). Every field defaults to "not chosen" or off.
 */
export const tiktokOptionsSchema = z
  .object({
    privacyLevel: z.enum(TIKTOK_PRIVACY).nullable().default(null),
    allowComments: z.boolean().default(false),
    allowDuet: z.boolean().default(false),
    allowStitch: z.boolean().default(false),
    /** "Your brand": promotes the account holder's own business. */
    yourBrand: z.boolean().default(false),
    /** "Branded content": paid for by a third party. Never private (TikTok's rule). */
    brandedContent: z.boolean().default(false),
  })
  .strict();
export type TikTokOptions = z.infer<typeof tiktokOptionsSchema>;

/** A target as the composer sends it: an account it may post to (`page:<id>` / `account:<id>`) and its options. */
export const targetInputSchema = z.object({
  ref: z.string().regex(/^(page|account):[0-9a-f-]{36}$/),
  options: z.record(z.unknown()).default({}),
});

export const saveDraftSchema = z.object({
  id: z.string().uuid().nullable().default(null),
  caption: z.string().max(MAX_CAPTION).default(''),
  mediaKeys: z.array(z.string().max(200)).max(MAX_SOCIAL_PHOTOS).default([]),
  listingId: z.string().uuid().nullable().default(null),
  targets: z.array(targetInputSchema).max(12).default([]),
  aiDrafted: z.boolean().default(false),
});
export type SaveDraftInput = z.input<typeof saveDraftSchema>;

/** A post's key in the private bucket: `posts/<agencyId>/<uuid>.<ext>`, nothing else. */
const KEY = /^posts\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|mp4|mov)$/;
export function socialKeyBelongsTo(key: string, agencyId: string): boolean {
  return KEY.test(key) && key.startsWith(`posts/${agencyId}/`);
}
export function newSocialKey(agencyId: string, contentType: string): string {
  const t = SOCIAL_MEDIA_TYPES[contentType.toLowerCase()];
  if (!t) throw new Error(`Unsupported type: ${contentType}`);
  return `posts/${agencyId}/${crypto.randomUUID()}.${t.ext}`;
}

/** TikTok direct post: a single video. Up to 20 MB goes in one piece; above, 10 MB chunks with the rest in the last. */
export const TIKTOK_SINGLE_CHUNK_MAX = 20 * MB;
export const TIKTOK_CHUNK = 10 * MB;

/**
 * Everything that stops this post going to these platforms, in words for the person. Empty: it may be published.
 * `audited`: TikTok has approved the app (TIKTOK_AUDITED=1); before that only "Only me" posts are possible.
 */
export function postProblems(
  post: { caption: string; media: readonly Pick<SocialPostMedia, 'kind' | 'bytes'>[] },
  targets: readonly { platform: SocialPostPlatform; options?: Record<string, unknown> }[],
  opts: { audited?: boolean } = {},
): string[] {
  const out: string[] = [];
  const caption = post.caption.trim();
  const photos = post.media.filter((m) => m.kind === 'image').length;
  const videos = post.media.filter((m) => m.kind === 'video').length;
  if (!targets.length) out.push('Choose at least one account to post to.');
  if (videos > 1 || (videos === 1 && photos > 0)) out.push('A post has photos or one video, not both.');
  if (photos > MAX_SOCIAL_PHOTOS) out.push(`Up to ${MAX_SOCIAL_PHOTOS} photos.`);
  if (!caption && !post.media.length) out.push('Write something or add a photo or video.');
  if (caption.length > MAX_CAPTION) out.push(`The caption is over ${MAX_CAPTION} characters.`);

  for (const platform of new Set(targets.map((t) => t.platform))) {
    const label = PLATFORM_LABEL[platform];
    const limit = CAPTION_LIMIT[platform];
    if (limit && caption.length > limit) out.push(`${label} takes up to ${limit} characters (this is ${caption.length}).`);
    if (platform === 'instagram') {
      if (!post.media.length) out.push('Instagram needs a photo or a video.');
      if ((caption.match(/#[^\s#]+/g) ?? []).length > INSTAGRAM_HASHTAGS) out.push(`Instagram takes up to ${INSTAGRAM_HASHTAGS} hashtags.`);
    }
    if (platform === 'linkedin' && photos > 1) out.push('LinkedIn: one photo or one video a post in this version.');
    if (platform === 'tiktok') {
      if (videos !== 1) out.push('TikTok needs one video (photo posts are not available yet).');
    }
  }
  for (const t of targets.filter((x) => x.platform === 'tiktok')) {
    const o = tiktokOptionsSchema.safeParse(t.options ?? {});
    if (!o.success) {
      out.push('TikTok’s settings are not valid. Choose them again.');
      continue;
    }
    if (!o.data.privacyLevel) out.push('TikTok: choose who can see the video.');
    else if (!opts.audited && o.data.privacyLevel !== 'SELF_ONLY') out.push('TikTok: until TikTok approves this app, videos can only be posted as “Only me”.');
    if (o.data.brandedContent && o.data.privacyLevel === 'SELF_ONLY') out.push('TikTok: branded content cannot be private.');
  }
  return [...new Set(out)];
}

export function tiktokAudited(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TIKTOK_AUDITED?.trim() === '1';
}
