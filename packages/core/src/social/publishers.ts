import { randomBytes } from 'node:crypto';
import type { SocialPostMedia } from '@repo/db/schema';
import { igCall, igPostForm } from '../integrations/instagram-oauth';
import { graphCall, graphPostForm, type MetaClient } from '../integrations/meta-oauth';
import { call, kindForStatus, ProviderError, str, type Fetch } from '../integrations/provider-http';
import { TIKTOK_API, tiktokError } from '../integrations/tiktok-oauth';
import { TIKTOK_CHUNK, TIKTOK_SINGLE_CHUNK_MAX, tiktokOptionsSchema, type SocialPostPlatform } from './post-schema';
import type { SocialStorage } from './storage';

/**
 * ADR 0117: one platform's publishing, as two steps the worker calls a tick at a time:
 *   publishPost        — the first step (create the post, or start the container / upload);
 *   checkPublishStatus — every later one (upload the next parts, poll processing, then publish).
 * Each returns where the target stands, with its progress in `state` (kept on the row between ticks). Connecting
 * and renewing tokens are the integrations' OAuth adapters (ADR 0020), not this.
 *
 * Endpoints and fields are the platforms' own docs as read on 2026-12-15 (see ADR 0117). A refusal the platform
 * will repeat (4xx) is a `PublishRefused`; a ProviderError of kind failed/rate_limited is worth a retry.
 */

export type StepResult =
  | { kind: 'published'; externalPostId: string; url: string | null }
  | { kind: 'processing'; state: Record<string, unknown>; checkInMs: number };

export class PublishRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublishRefused';
  }
}

export type PublishContext = {
  platform: SocialPostPlatform;
  token: string;
  /** Facebook: the Page id. Instagram: the IG user id (`user_id`). LinkedIn: the member's `sub`, or a Company Page's `urn:li:organization:{id}`. TikTok: open_id. */
  accountId: string;
  caption: string;
  media: readonly SocialPostMedia[];
  options: Record<string, unknown>;
  state: Record<string, unknown>;
  storage: SocialStorage;
  fetch: Fetch;
  now: () => Date;
  /** Meta's app (for appsecret_proof); null when Facebook is not set up on this server. */
  meta: MetaClient | null;
  /** TikTok has approved the app; before that every post is SELF_ONLY. */
  tiktokAudited: boolean;
  /** Stop starting new upload parts after this many ms in one step (the tick is 60 s for everything). */
  budgetMs?: number;
};

export type SocialPublisher = {
  publishPost(ctx: PublishContext): Promise<StepResult>;
  checkPublishStatus(ctx: PublishContext): Promise<StepResult>;
};

const BUDGET_MS = 15_000;
const MAX_UPLOAD_MS = 60_000;

/** A 4xx (not 401/429) from a platform is its answer, not a hiccup: stop retrying. */
function refusedOr(err: unknown, what: string): never {
  if (err instanceof ProviderError && err.status !== null && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429) {
    throw new PublishRefused(`${what} refused the post: ${err.message}`);
  }
  throw err;
}

/** PUT raw bytes to an upload URL a platform handed out. Longer than the JSON calls' 10 s: a part is megabytes. */
async function putBytes(fetchImpl: Fetch, what: string, url: string, bytes: Uint8Array, headers: Record<string, string>): Promise<Headers> {
  let res: Response;
  try {
    res = await fetchImpl(url, { method: 'PUT', headers, body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, signal: AbortSignal.timeout(MAX_UPLOAD_MS) });
  } catch {
    throw new ProviderError('failed', `${what} could not be reached for the upload`);
  }
  await res.arrayBuffer().catch(() => undefined);
  if (res.status >= 200 && res.status < 300) return res.headers;
  throw new ProviderError(kindForStatus(res.status), `${what} answered ${res.status} to the upload`, res.status);
}

/** Past the step's budget? Asked AFTER each part, so every step moves at least one part forward. */
const elapsed = (ctx: PublishContext, startedAt: number) => Date.now() - startedAt > (ctx.budgetMs ?? BUDGET_MS);

// ── Facebook Page (Pages API: /feed, /photos, /videos) ───────────────────────────────────────────────────────────

function metaOf(ctx: PublishContext): MetaClient {
  if (!ctx.meta) throw new PublishRefused('Facebook is not set up on this server (META_APP_ID, META_APP_SECRET)');
  return ctx.meta;
}

const facebook: SocialPublisher = {
  async publishPost(ctx) {
    return this.checkPublishStatus(ctx);
  },
  async checkPublishStatus(ctx) {
    const meta = metaOf(ctx);
    const page = encodeURIComponent(ctx.accountId);
    const post = (path: string, fields: Record<string, string>) => graphPostForm(meta, ctx.fetch, 'Facebook', path, ctx.token, fields).catch((e) => refusedOr(e, 'Facebook'));
    const done = (id: string): StepResult => ({ kind: 'published', externalPostId: id, url: `https://www.facebook.com/${id}` });
    const video = ctx.media.find((m) => m.kind === 'video');
    const photos = ctx.media.filter((m) => m.kind === 'image');

    if (video) {
      // shortcut: `file_url` is in the Page videos reference but its guide shows only the resumable upload; confirm
      // with the first live video (TEST-PLAN SP2) and move to the resumable upload if Meta refuses the URL.
      const { json } = await post(`/${page}/videos`, { file_url: await ctx.storage.signedUrl(video.key), description: ctx.caption });
      const id = str(json?.id);
      if (!id) throw new PublishRefused('Facebook did not return the video');
      return done(id);
    }
    if (photos.length === 0) {
      const { json } = await post(`/${page}/feed`, { message: ctx.caption });
      const id = str(json?.id);
      if (!id) throw new PublishRefused('Facebook did not return the post');
      return done(id);
    }
    if (photos.length === 1) {
      const { json } = await post(`/${page}/photos`, { url: await ctx.storage.signedUrl(photos[0]!.key), message: ctx.caption });
      const id = str(json?.post_id) ?? str(json?.id);
      if (!id) throw new PublishRefused('Facebook did not return the post');
      return done(id);
    }
    // Several photos: each uploaded unpublished, a few a tick, then one post that attaches them.
    // shortcut: attached_media is Meta's long-standing multi-photo form but was not on the pages read on 2026-12-15;
    // confirm with the first live album (TEST-PLAN SP2).
    const ids = Array.isArray(ctx.state.photoIds) ? (ctx.state.photoIds as string[]) : [];
    const startedAt = Date.now();
    while (ids.length < photos.length) {
      const { json } = await post(`/${page}/photos`, { url: await ctx.storage.signedUrl(photos[ids.length]!.key), published: 'false' });
      const id = str(json?.id);
      if (!id) throw new PublishRefused('Facebook did not return a photo');
      ids.push(id);
      if (elapsed(ctx, startedAt)) break;
    }
    if (ids.length < photos.length) return { kind: 'processing', state: { ...ctx.state, photoIds: ids }, checkInMs: 0 };
    const fields: Record<string, string> = { message: ctx.caption };
    ids.forEach((id, i) => (fields[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
    const { json } = await post(`/${page}/feed`, fields);
    const id = str(json?.id);
    if (!id) throw new PublishRefused('Facebook did not return the post');
    return done(id);
  },
};

// ── Instagram (ADR 0118: its own login, graph.instagram.com; containers, status_code, media_publish) ───────────────────────────────────────────────────────────

const instagram: SocialPublisher = {
  async publishPost(ctx) {
    const ig = encodeURIComponent(ctx.accountId);
    const create = async (fields: Record<string, string>) => {
      const { json } = await igPostForm(ctx.fetch, 'Instagram', `/${ig}/media`, ctx.token, fields).catch((e) => refusedOr(e, 'Instagram'));
      const id = str(json?.id);
      if (!id) throw new PublishRefused('Instagram did not return a container');
      return id;
    };
    const video = ctx.media.find((m) => m.kind === 'video');
    const photos = ctx.media.filter((m) => m.kind === 'image');
    let container: string;
    if (video) container = await create({ media_type: 'REELS', video_url: await ctx.storage.signedUrl(video.key), caption: ctx.caption });
    else if (photos.length === 1) container = await create({ image_url: await ctx.storage.signedUrl(photos[0]!.key), caption: ctx.caption });
    else {
      const children: string[] = [];
      for (const p of photos) children.push(await create({ image_url: await ctx.storage.signedUrl(p.key), is_carousel_item: 'true' }));
      container = await create({ media_type: 'CAROUSEL', children: children.join(','), caption: ctx.caption });
    }
    // Meta: poll status_code about once a minute; a photo is usually FINISHED by the next tick.
    return { kind: 'processing', state: { container, startedAt: ctx.now().toISOString() }, checkInMs: 15_000 };
  },
  async checkPublishStatus(ctx) {
    const container = str(ctx.state.container);
    if (!container) return this.publishPost(ctx);
    const { json } = await igCall(ctx.fetch, 'Instagram', 'GET', `/${encodeURIComponent(container)}`, ctx.token, { fields: 'status_code' }).catch((e) => refusedOr(e, 'Instagram'));
    const status = str(json?.status_code);
    if (status === 'ERROR' || status === 'EXPIRED') throw new PublishRefused(status === 'EXPIRED' ? 'Instagram let the upload expire (it was not published within 24 hours)' : 'Instagram could not process the photo or video');
    if (status !== 'FINISHED' && status !== 'PUBLISHED') return { kind: 'processing', state: ctx.state, checkInMs: 60_000 };
    const { json: pub } = await igPostForm(ctx.fetch, 'Instagram', `/${encodeURIComponent(ctx.accountId)}/media_publish`, ctx.token, { creation_id: container }).catch((e) => refusedOr(e, 'Instagram'));
    const id = str(pub?.id);
    if (!id) throw new PublishRefused('Instagram did not return the post');
    let url: string | null = null;
    try {
      const { json: m } = await igCall(ctx.fetch, 'Instagram', 'GET', `/${encodeURIComponent(id)}`, ctx.token, { fields: 'permalink' });
      url = str(m?.permalink);
    } catch {
      url = null; // it is published; the link is a courtesy
    }
    return { kind: 'published', externalPostId: id, url };
  },
};

// ── LinkedIn (Images / Videos API, then /rest/posts) ─────────────────────────────────────────────────────────────

const LINKEDIN_API = 'https://api.linkedin.com/rest';
/** shortcut: LinkedIn retires a version about a year after release; bump this before 2027-11 (docs list li-lms-2026-11). */
export const LINKEDIN_VERSION = '202611';

/**
 * LinkedIn's commentary is "little text": reserved characters must be escaped or the post is cut at the first one.
 * shortcut: the list is from LinkedIn's little-text docs, not re-read on 2026-12-15; check one post with ( ) # @.
 */
export function littleText(s: string): string {
  return s.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
}

function linkedinAuthor(accountId: string): string {
  return accountId.startsWith('urn:li:') ? accountId : `urn:li:person:${accountId}`;
}

const linkedin: SocialPublisher = {
  async publishPost(ctx) {
    return this.checkPublishStatus(ctx);
  },
  async checkPublishStatus(ctx) {
    const author = linkedinAuthor(ctx.accountId);
    const h = { authorization: `Bearer ${ctx.token}`, 'x-restli-protocol-version': '2.0.0', 'linkedin-version': LINKEDIN_VERSION, 'content-type': 'application/json' };
    const rest = (path: string, method: 'GET' | 'POST', body?: unknown) =>
      call(ctx.fetch, 'LinkedIn', `${LINKEDIN_API}${path}`, { method, headers: h, ...(body ? { body: JSON.stringify(body) } : {}) }).catch((e) => refusedOr(e, 'LinkedIn'));
    const createPost = async (mediaUrn: string | null): Promise<StepResult> => {
      const r = await rest('/posts', 'POST', {
        author,
        commentary: littleText(ctx.caption),
        visibility: 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
        ...(mediaUrn ? { content: { media: { id: mediaUrn } } } : {}),
      });
      const urn = r.headers.get('x-restli-id');
      if (!urn) throw new PublishRefused('LinkedIn did not return the post');
      return { kind: 'published', externalPostId: urn, url: `https://www.linkedin.com/feed/update/${urn}` };
    };

    const item = ctx.media[0];
    if (!item) return createPost(null);

    if (item.kind === 'image') {
      const { json } = await rest('/images?action=initializeUpload', 'POST', { initializeUploadRequest: { owner: author } });
      const value = json?.value as { uploadUrl?: unknown; image?: unknown } | undefined;
      const uploadUrl = str(value?.uploadUrl);
      const image = str(value?.image);
      if (!uploadUrl || !image) throw new PublishRefused('LinkedIn did not accept the photo');
      await putBytes(ctx.fetch, 'LinkedIn', uploadUrl, await ctx.storage.readRange(item.key, 0, item.bytes - 1), { authorization: `Bearer ${ctx.token}` }).catch((e) => refusedOr(e, 'LinkedIn'));
      return createPost(image);
    }

    // A video: initialize, upload the parts LinkedIn names (a few a tick), finalize, wait for AVAILABLE, then post.
    type Part = { firstByte: number; lastByte: number; uploadUrl: string };
    let s = ctx.state as { video?: string; uploadToken?: string; parts?: Part[]; etags?: string[]; finalized?: boolean };
    if (!s.video) {
      const { json } = await rest('/videos?action=initializeUpload', 'POST', { initializeUploadRequest: { owner: author, fileSizeBytes: item.bytes, uploadCaptions: false, uploadThumbnail: false } });
      const v = json?.value as { video?: unknown; uploadToken?: unknown; uploadInstructions?: unknown } | undefined;
      const parts = Array.isArray(v?.uploadInstructions) ? (v.uploadInstructions as Record<string, unknown>[]).map((p) => ({ firstByte: Number(p.firstByte), lastByte: Number(p.lastByte), uploadUrl: String(p.uploadUrl ?? '') })) : [];
      if (!str(v?.video) || !parts.length || parts.some((p) => !p.uploadUrl || !Number.isFinite(p.firstByte) || !Number.isFinite(p.lastByte))) throw new PublishRefused('LinkedIn did not accept the video');
      s = { video: str(v?.video)!, uploadToken: str(v?.uploadToken) ?? '', parts, etags: [] };
    }
    const etags = [...(s.etags ?? [])];
    const parts = s.parts ?? [];
    const startedAt = Date.now();
    while (etags.length < parts.length) {
      const p = parts[etags.length]!;
      // The video upload takes no Authorization header (LinkedIn's Videos API): the URL is the credential.
      const headers = await putBytes(ctx.fetch, 'LinkedIn', p.uploadUrl, await ctx.storage.readRange(item.key, p.firstByte, p.lastByte), { 'content-type': 'application/octet-stream' }).catch((e) => refusedOr(e, 'LinkedIn'));
      const etag = headers.get('etag');
      if (!etag) throw new PublishRefused('LinkedIn did not confirm a part of the video');
      etags.push(etag);
      if (elapsed(ctx, startedAt)) break;
    }
    if (etags.length < parts.length) return { kind: 'processing', state: { ...s, etags }, checkInMs: 0 };
    if (!s.finalized) {
      await rest('/videos?action=finalizeUpload', 'POST', { finalizeUploadRequest: { video: s.video, uploadToken: s.uploadToken ?? '', uploadedPartIds: etags } });
      return { kind: 'processing', state: { ...s, etags, finalized: true }, checkInMs: 30_000 };
    }
    const { json } = await rest(`/videos/${encodeURIComponent(s.video!)}`, 'GET');
    const status = str(json?.status);
    if (status === 'PROCESSING_FAILED') throw new PublishRefused(`LinkedIn could not process the video${str(json?.processingFailureReason) ? `: ${str(json?.processingFailureReason)}` : ''}`);
    if (status !== 'AVAILABLE') return { kind: 'processing', state: { ...s, etags }, checkInMs: 60_000 };
    return createPost(s.video!);
  },
};

// ── TikTok (creator_info, video/init FILE_UPLOAD, chunks, status/fetch) ──────────────────────────────────────────

/** How TikTok wants a file cut: one piece up to TIKTOK_SINGLE_CHUNK_MAX, else 10 MB chunks with the rest in the last. Pure. */
export function tiktokChunks(size: number): { chunkSize: number; total: number } {
  if (size <= TIKTOK_SINGLE_CHUNK_MAX) return { chunkSize: size, total: 1 };
  return { chunkSize: TIKTOK_CHUNK, total: Math.floor(size / TIKTOK_CHUNK) };
}

const tiktok: SocialPublisher = {
  async publishPost(ctx) {
    const video = ctx.media.find((m) => m.kind === 'video');
    if (!video) throw new PublishRefused('TikTok needs a video');
    const api = (path: string, body?: unknown) =>
      call(ctx.fetch, 'TikTok', `${TIKTOK_API}${path}`, { method: 'POST', headers: { authorization: `Bearer ${ctx.token}`, 'content-type': 'application/json; charset=UTF-8' }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch((e) => refusedOr(e, 'TikTok'));
    // creator_info before every post (TikTok's rule): the privacy levels this account offers, its interaction switches.
    const info = await api('/post/publish/creator_info/query/');
    const infoError = tiktokError(info.json);
    if (infoError) throw new PublishRefused(`TikTok will not take a post from this account now (${infoError})`);
    const d = (info.json?.data ?? {}) as { privacy_level_options?: unknown; comment_disabled?: unknown; duet_disabled?: unknown; stitch_disabled?: unknown };
    const offered = Array.isArray(d.privacy_level_options) ? (d.privacy_level_options as unknown[]).map(String) : [];
    const o = tiktokOptionsSchema.parse(ctx.options);
    // The safeguard (ADR 0117 §5): an unaudited app may only post SELF_ONLY, whatever was chosen.
    const privacy = ctx.tiktokAudited ? o.privacyLevel : 'SELF_ONLY';
    if (!privacy || !offered.includes(privacy)) throw new PublishRefused('TikTok does not offer that privacy setting for this account now. Choose it again.');
    const { chunkSize, total } = tiktokChunks(video.bytes);
    const init = await api('/post/publish/video/init/', {
      post_info: {
        title: ctx.caption,
        privacy_level: privacy,
        disable_comment: !o.allowComments || d.comment_disabled === true,
        disable_duet: !o.allowDuet || d.duet_disabled === true,
        disable_stitch: !o.allowStitch || d.stitch_disabled === true,
        brand_content_toggle: o.brandedContent,
        brand_organic_toggle: o.yourBrand,
      },
      source_info: { source: 'FILE_UPLOAD', video_size: video.bytes, chunk_size: chunkSize, total_chunk_count: total },
    });
    const initError = tiktokError(init.json);
    if (initError) throw new PublishRefused(`TikTok refused the post (${initError})`);
    const data = init.json?.data as { publish_id?: unknown; upload_url?: unknown } | undefined;
    const publishId = str(data?.publish_id);
    const uploadUrl = str(data?.upload_url);
    if (!publishId || !uploadUrl) throw new PublishRefused('TikTok did not return where to upload');
    return this.checkPublishStatus({ ...ctx, state: { publishId, uploadUrl, chunkSize, total, sent: 0, privacy } });
  },
  async checkPublishStatus(ctx) {
    const video = ctx.media.find((m) => m.kind === 'video');
    const s = ctx.state as { publishId?: string; uploadUrl?: string; chunkSize?: number; total?: number; sent?: number; privacy?: string };
    if (!s.publishId) return this.publishPost(ctx);
    let sent = s.sent ?? 0;
    const total = s.total ?? 1;
    const chunk = s.chunkSize ?? 0;
    const startedAt = Date.now();
    while (video && sent < total) {
      const from = sent * chunk;
      const to = sent === total - 1 ? video.bytes - 1 : from + chunk - 1;
      await putBytes(ctx.fetch, 'TikTok', s.uploadUrl ?? '', await ctx.storage.readRange(video.key, from, to), {
        'content-type': video.contentType === 'video/quicktime' ? 'video/quicktime' : 'video/mp4',
        'content-range': `bytes ${from}-${to}/${video.bytes}`,
      }).catch((e) => refusedOr(e, 'TikTok'));
      sent += 1;
      if (elapsed(ctx, startedAt)) break;
    }
    if (sent < total) return { kind: 'processing', state: { ...s, sent }, checkInMs: 0 };
    const r = await call(ctx.fetch, 'TikTok', `${TIKTOK_API}/post/publish/status/fetch/`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ctx.token}`, 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ publish_id: s.publishId }),
    }).catch((e) => refusedOr(e, 'TikTok'));
    const err = tiktokError(r.json);
    if (err) throw new PublishRefused(`TikTok could not say how the post is going (${err})`);
    const data = (r.json?.data ?? {}) as { status?: unknown; fail_reason?: unknown; publicaly_available_post_id?: unknown };
    if (data.status === 'FAILED') throw new PublishRefused(`TikTok could not post the video${str(data.fail_reason) ? ` (${str(data.fail_reason)})` : ''}`);
    if (data.status !== 'PUBLISH_COMPLETE') return { kind: 'processing', state: { ...s, sent }, checkInMs: 60_000 };
    // TikTok spells it "publicaly"; it is only there once a public post has passed moderation.
    const ids = Array.isArray(data.publicaly_available_post_id) ? data.publicaly_available_post_id.map(String) : [];
    return { kind: 'published', externalPostId: ids[0] ?? s.publishId, url: null };
  },
};

// ── The mock (INTEGRATIONS_STUB=1 tokens only, never production) ─────────────────────────────────────────────────

/** How long the mock "processes" Instagram, LinkedIn and TikTok: long enough that the next tick finishes it. */
export const MOCK_PROCESSING_MS = 20_000;

/**
 * Answers like a platform without one: Facebook posts at once; the others "process" for MOCK_PROCESSING_MS first, as
 * containers and uploads do. A caption with `#mockfail` is refused, so the failure path can be seen too. Every
 * photo and video is still signed, so a missing file fails here as it would for real.
 */
export const mockPublisher: SocialPublisher = {
  async publishPost(ctx) {
    if (/#mockfail\b/i.test(ctx.caption)) throw new PublishRefused(`The test ${ctx.platform} refused this post (#mockfail)`);
    for (const m of ctx.media) await ctx.storage.signedUrl(m.key);
    if (ctx.platform === 'facebook') return mockDone(ctx.platform);
    return { kind: 'processing', state: { mockReadyAt: new Date(ctx.now().getTime() + MOCK_PROCESSING_MS).toISOString() }, checkInMs: MOCK_PROCESSING_MS };
  },
  async checkPublishStatus(ctx) {
    const ready = str(ctx.state.mockReadyAt);
    if (!ready) return this.publishPost(ctx);
    if (ctx.now().getTime() < new Date(ready).getTime()) return { kind: 'processing', state: ctx.state, checkInMs: 5_000 };
    return mockDone(ctx.platform);
  },
};

function mockDone(platform: SocialPostPlatform): StepResult {
  return { kind: 'published', externalPostId: `mock_${platform}_${randomBytes(6).toString('hex')}`, url: null };
}

export const PUBLISHERS: Record<SocialPostPlatform, SocialPublisher> = { facebook, instagram, linkedin, tiktok };
