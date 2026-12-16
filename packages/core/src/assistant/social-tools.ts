import type { z } from 'zod';
import { and, eq, inArray } from 'drizzle-orm';
import { listing, property, socialPost, type Db, type DbOrTx, type SocialPostMedia } from '@repo/db';
import { can, type Actor } from '../permissions';
import { formatAddress } from '../listings/listing-schema';
import { listingScopeFilters } from '../listings/scope';
import { listingPhotos } from '../media/listing-media';
import { storageObjectUrl } from '../media/media-url';
import { listPostingAccounts, publishSocialPost, saveSocialDraft } from '../social/posts';
import { newSocialKey, PLATFORM_LABEL, postProblems, socialKeyBelongsTo, tiktokAudited, type SocialPostPlatform } from '../social/post-schema';
import { copyIntoSocial, deleteSocialObject, describeSocialObject } from '../social/storage';
import { localDateTimeToInstant } from '../time/local-input';
import { resolveHandle } from './handles';
import { propose, type FrozenArgs } from './actions';
import { figuresIn, NOTHING_YET, refused, UNKNOWN_REF } from './write-tools';
import type { draftSocialPostInput, ProposalCard, scheduleSocialPostInput, socialPostOptionsInput } from './schema';
import type { ToolContext, ToolOutcome } from './tools';

/**
 * ADR 0117: the assistant writes a social post's caption and PROPOSES saving it as a draft. Approve saves a draft in
 * Social posts — nothing more (CLAUDE.md #7): no account, no photo, nothing posted. The person adds the photos and
 * accounts there and presses Publish or Schedule themselves.
 */

const WRITTEN = 'Written with the assistant: read every word and every figure — it is saved as you see it here, and you can change it before posting.';

/** A listing reference → the listing this person works on and its address; a string is why not; null: none given. */
async function listingOf(ctx: ToolContext, ref: string | undefined): Promise<{ id: string; address: string } | string | null> {
  if (!ref) return null;
  const id = resolveHandle(ctx.handles, ref, 'listing');
  if (!id) return UNKNOWN_REF;
  const [row] = await ctx.db
    .select({ id: listing.id, unit: property.unit, streetNumber: property.streetNumber, street: property.street, suburb: property.suburb, state: property.state, postcode: property.postcode })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(eq(listing.id, id), ...listingScopeFilters(ctx.actor)))
    .limit(1);
  return row ? { id: row.id, address: formatAddress(row) } : 'That listing is not one this person works on.';
}

export async function proposeDraftSocialPost(ctx: ToolContext, input: z.infer<typeof draftSocialPostInput>, label: string): Promise<ToolOutcome> {
  const { actor } = ctx;
  if (!actor.agencyId || !can(actor, 'social_post:create', { type: 'social_post', agencyId: actor.agencyId })) return refused('This person may not write social posts.', label);
  const l = await listingOf(ctx, input.listing);
  if (typeof l === 'string') return refused(l, label);
  const listingId = l?.id ?? null;
  const about = l?.address ?? 'Nothing in particular';
  const figures = figuresIn(input.caption);
  const card: ProposalCard = {
    title: 'Save a social post draft',
    contact: { id: '', name: '' },
    lines: [
      { label: 'About', value: about },
      { label: 'Status', value: 'Draft — nothing is posted. Open Social posts to add photos and choose accounts, then press Publish.' },
    ],
    text: { label: 'Caption', value: input.caption },
    ...(figures.length ? { figures } : {}),
    notes: [NOTHING_YET, WRITTEN],
  };
  const args: FrozenArgs = { tool: 'draft_social_post', caption: input.caption, listingId };
  return propose(ctx, label, { tool: 'draft_social_post', args, card, contactId: null });
}

/** Approve: `social_post:create` again inside saveSocialDraft; no media and no targets, so no network. */
export async function runDraftSocialPost(tx: Db, actor: Actor, args: Extract<FrozenArgs, { tool: 'draft_social_post' }>): Promise<{ result: Record<string, unknown> }> {
  const { id } = await saveSocialDraft(tx, actor, { caption: args.caption, listingId: args.listingId, aiDrafted: true }, { describe: async () => [] });
  return { result: { socialPostId: id } };
}

/** The read-back: the draft is there and still a draft. */
export async function verifyDraftSocialPost(tx: DbOrTx, result: Record<string, unknown>): Promise<boolean> {
  const [row] = await tx.select({ status: socialPost.status }).from(socialPost).where(eq(socialPost.id, String(result.socialPostId ?? ''))).limit(1);
  return row?.status === 'draft';
}

// ── ADR 0119: the Social Media Control chat ─────────────────────────────────────────────────────────────────────────

const mayPost = (actor: Actor) => Boolean(actor.agencyId && can(actor, 'social_post:create', { type: 'social_post', agencyId: actor.agencyId }));
const NO_TIKTOK = 'TikTok is posted from Social posts, where TikTok’s own choices are shown.';
/** Listing photos the platforms can take: the copy made for a post is JPEG, which every one of them accepts. */
const isJpegKey = (key: string) => /\.jpe?g$/i.test(key);

/** What this person may post to (theirs; an owner/admin also the agency's) and, for a listing, its photos by number. */
export async function socialPostOptions(ctx: ToolContext, input: z.infer<typeof socialPostOptionsInput>, label: string): Promise<ToolOutcome> {
  const { actor, db } = ctx;
  if (!mayPost(actor)) return refused('This person may not write social posts.', label);
  const l = await listingOf(ctx, input.listing);
  if (typeof l === 'string') return refused(l, label);
  const accounts = (await listPostingAccounts(db, actor)).filter((a) => a.platform !== 'tiktok');
  const photos = l ? await listingPhotos(db, l.id) : [];
  return {
    label,
    result: {
      accounts: accounts.map((a) => ({ ref: a.ref, platform: PLATFORM_LABEL[a.platform], name: a.name })),
      ...(accounts.length ? {} : { none: 'No Facebook Page, Instagram or LinkedIn account is connected for this person. They connect one on Social posts (Pages) or Settings → Connectors.' }),
      tiktok: NO_TIKTOK,
      ...(l
        ? {
            listing: l.address,
            photos: photos.map((p, i) => ({ number: i + 1, main: p.isMain, caption: p.caption, usable: isJpegKey(p.storageKey) })),
            ...(photos.some((p) => !isJpegKey(p.storageKey)) ? { photo_note: 'Photos marked usable: false are not JPEG; the person uploads those in this chat instead.' } : {}),
          }
        : {}),
      rules: 'Instagram needs a photo or a video. A post has photos (up to 10) or one video, not both. LinkedIn takes one photo or one video. Captions: up to 2,200 characters for Instagram, 3,000 otherwise.',
    },
  };
}

const fmtWhen = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-AU', { timeZone, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(at);

/**
 * One card that publishes (no date) or schedules the post. Everything is checked and the media fixed HERE, before
 * any transaction: listing photos are copied into the social bucket, uploads are looked at. Approve then only
 * writes, as the person, through the same doors as the composer.
 */
export async function proposeScheduleSocialPost(ctx: ToolContext, input: z.infer<typeof scheduleSocialPostInput>, label: string): Promise<ToolOutcome> {
  const { actor, db, now } = ctx;
  if (!mayPost(actor)) return refused('This person may not write social posts.', label);
  const agencyId = actor.agencyId!;
  const l = await listingOf(ctx, input.listing);
  if (typeof l === 'string') return refused(l, label);

  const mine = new Map((await listPostingAccounts(db, actor)).map((a) => [a.ref, a]));
  const targets = [...new Set(input.accounts)].map((ref) => mine.get(ref));
  if (targets.some((t) => !t)) return refused('One of those accounts is not one this person may post to. Call social_post_options and use its refs.', label);
  if (targets.some((t) => t!.platform === 'tiktok')) return refused(NO_TIKTOK, label);

  let at: Date | null = null;
  if (input.date || input.time) {
    if (!input.date) return refused('Give the date as well as the time.', label);
    at = localDateTimeToInstant(input.date, input.time ?? '09:00', ctx.timeZone);
    if (!at) return refused('That date or time is not valid.', label);
    if (at.getTime() < now.getTime() + 60_000) return refused('That time has passed. Ask for a time in the future, or leave the date out to post now.', label);
    if (at.getTime() > now.getTime() + 60 * 86_400_000) return refused('Posts can be scheduled up to 60 days ahead.', label);
  }

  // Listing photos by number, then uploads: checked before anything is copied.
  const picked: string[] = [];
  if (input.listing_photos?.length) {
    if (!l) return refused('Name the listing (a P reference) to use its photos.', label);
    const photos = await listingPhotos(db, l.id);
    for (const n of [...new Set(input.listing_photos)]) {
      const p = photos[n - 1];
      if (!p) return refused(`The listing has no photo ${n}: it has ${photos.length}.`, label);
      if (!isJpegKey(p.storageKey)) return refused(`Photo ${n} is not a JPEG, which Instagram needs. Ask the person to upload it in this chat instead.`, label);
      picked.push(p.storageKey);
    }
  }
  const uploads: SocialPostMedia[] = [];
  for (const key of [...new Set(input.uploads ?? [])]) {
    if (!socialKeyBelongsTo(key, agencyId)) return refused('That upload is not one made in this agency. Use the [photo: …] or [video: …] the person sent.', label);
    const d = await describeSocialObject(key).catch((err: unknown) => (err instanceof Error ? err.message : 'not readable'));
    if (!d || typeof d === 'string') return refused(`An upload could not be used: ${d ?? 'it is not there any more'}.`, label);
    uploads.push({ key, kind: d.contentType.startsWith('video/') ? 'video' : 'image', contentType: d.contentType, bytes: d.bytes });
  }
  const planned: SocialPostMedia[] = [...picked.map((key) => ({ key, kind: 'image' as const, contentType: 'image/jpeg', bytes: 1 })), ...uploads];
  const platforms = targets.map((t) => ({ platform: t!.platform as SocialPostPlatform, options: {} }));
  const problems = postProblems({ caption: input.caption, media: planned }, platforms, { audited: tiktokAudited(ctx.env) });
  if (problems.length) return refused(`${problems.join(' ')} Ask the person how to change it.`, label);

  // shortcut: copies for a card nobody approves stay in the private bucket (invisible); sweep posts/ keys with no row if it grows.
  const copied: SocialPostMedia[] = [];
  try {
    for (const key of picked) {
      const url = storageObjectUrl(key);
      if (!url) throw new Error('Media storage is not configured');
      const to = newSocialKey(agencyId, 'image/jpeg');
      copied.push({ key: to, kind: 'image', ...(await copyIntoSocial(url, to)) });
    }
  } catch (err) {
    await Promise.all(copied.map((m) => deleteSocialObject(m.key)));
    return refused(`The listing photos could not be prepared: ${err instanceof Error ? err.message : 'storage failed'}. Try again.`, label);
  }
  const media = [...copied, ...uploads];
  const video = media.find((m) => m.kind === 'video');
  const photoWords = [picked.length ? `${picked.length} from the listing` : '', uploads.filter((m) => m.kind === 'image').length ? `${uploads.filter((m) => m.kind === 'image').length} uploaded` : ''].filter(Boolean).join(' and ');
  const figures = figuresIn(input.caption);
  const card: ProposalCard = {
    title: at ? 'Schedule a social post' : 'Post to social media now',
    contact: { id: '', name: '' },
    lines: [
      { label: 'About', value: l?.address ?? 'Nothing in particular' },
      { label: 'Accounts', value: targets.map((t) => `${PLATFORM_LABEL[t!.platform]}: ${t!.name}`).join(' · ') },
      { label: 'Media', value: video ? '1 video (uploaded)' : photoWords ? `Photos: ${photoWords}` : 'None — text only' },
      { label: 'When', value: at ? `${fmtWhen(at, ctx.timeZone)} (${ctx.timeZone})` : 'As soon as you approve (within a minute or two)' },
    ],
    text: { label: 'Caption', value: input.caption },
    ...(figures.length ? { figures } : {}),
    notes: [
      NOTHING_YET,
      'Read every word and every figure: it goes out exactly as shown here.',
      at ? 'Until it starts, you can cancel it on Social posts.' : 'It goes out once you approve; Social posts shows how it went.',
    ],
  };
  const args: FrozenArgs = { tool: 'schedule_social_post', caption: input.caption, listingId: l?.id ?? null, media, targets: targets.map((t) => t!.ref), at: at?.toISOString() ?? null };
  return propose(ctx, label, { tool: 'schedule_social_post', args, card, contactId: null });
}

/** Approve: saved and approved as this person — every permission, account and platform rule asked again. */
export async function runScheduleSocialPost(tx: Db, actor: Actor, args: Extract<FrozenArgs, { tool: 'schedule_social_post' }>, now: Date): Promise<{ result: Record<string, unknown> }> {
  const { id } = await saveSocialDraft(
    tx,
    actor,
    { caption: args.caption, listingId: args.listingId, mediaKeys: args.media.map((m) => m.key), targets: args.targets.map((ref) => ({ ref, options: {} })), aiDrafted: true },
    { describe: async () => args.media },
  );
  const r = await publishSocialPost(tx, actor, id, { at: args.at ? new Date(args.at) : null, now });
  return { result: { socialPostId: id, scheduledFor: r.scheduledFor.toISOString() } };
}

/** The read-back: the post is approved and on its way (or already out). */
export async function verifyScheduleSocialPost(tx: DbOrTx, result: Record<string, unknown>): Promise<boolean> {
  const [row] = await tx
    .select({ id: socialPost.id })
    .from(socialPost)
    .where(and(eq(socialPost.id, String(result.socialPostId ?? '')), inArray(socialPost.status, ['scheduled', 'publishing', 'published'])))
    .limit(1);
  return Boolean(row);
}
