import { describe, expect, it } from 'vitest';
import type { SocialPostMedia } from '@repo/db/schema';
import { appSecretProof } from '../integrations/meta-oauth';
import type { Fetch } from '../integrations/provider-http';
import { littleText, mockPublisher, MOCK_PROCESSING_MS, PUBLISHERS, PublishRefused, type PublishContext, type StepResult } from './publishers';

/** ADR 0117: each platform's publishing against a scripted platform — never the network. */

type Seen = { method: string; url: URL; headers: Record<string, string>; body: string };
type Route = (s: Seen) => { status?: number; body?: unknown; headers?: Record<string, string> };

function fakePlatform(routes: [match: string, route: Route][]) {
  const seen: Seen[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const body = init?.body instanceof ArrayBuffer ? `<${init.body.byteLength} bytes>` : init?.body ? String(init.body) : '';
    const s = { method: init?.method ?? 'GET', url: new URL(String(input)), headers, body };
    seen.push(s);
    const hit = routes.find(([m]) => `${s.method} ${s.url.origin}${s.url.pathname}${s.url.search}`.includes(m));
    const r = hit ? hit[1](s) : { status: 404, body: { error: { message: 'no route' } } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers ?? {} });
  }) as Fetch;
  return { fetchImpl, seen };
}

const storage = {
  signedUrl: async (key: string) => `https://storage.example/signed/${key}`,
  readRange: async (_key: string, from: number, to: number) => new Uint8Array(to - from + 1),
};
const img = (n: number): SocialPostMedia => ({ key: `posts/a/${n}.jpg`, kind: 'image', contentType: 'image/jpeg', bytes: 1000 });
const vid = (bytes = 9_000_000): SocialPostMedia => ({ key: 'posts/a/v.mp4', kind: 'video', contentType: 'video/mp4', bytes });
const meta = { appId: 'app', appSecret: 'secret' };

function ctx(over: Partial<PublishContext> & Pick<PublishContext, 'platform' | 'fetch'>): PublishContext {
  return { token: 'TOKEN', accountId: 'ACC', caption: 'Open home Saturday (10am) #Pakenham', media: [], options: {}, state: {}, storage, now: () => new Date('2026-12-15T00:00:00Z'), meta, tiktokAudited: false, ...over };
}
const form = (s: Seen) => new URLSearchParams(s.body);

describe('Facebook Page', () => {
  it('a text post goes to /feed with the caption in the body and the secret proved', async () => {
    const { fetchImpl, seen } = fakePlatform([['POST https://graph.facebook.com/v27.0/ACC/feed', () => ({ body: { id: 'ACC_1' } })]]);
    const r = await PUBLISHERS.facebook.publishPost(ctx({ platform: 'facebook', fetch: fetchImpl }));
    expect(r).toEqual({ kind: 'published', externalPostId: 'ACC_1', url: 'https://www.facebook.com/ACC_1' });
    expect(seen[0]!.url.search).toBe('');
    expect(Object.fromEntries(form(seen[0]!))).toEqual({ message: 'Open home Saturday (10am) #Pakenham', access_token: 'TOKEN', appsecret_proof: appSecretProof('TOKEN', 'secret') });
  });

  it('one photo by signed URL; several photos unpublished first, then attached to one post', async () => {
    const one = fakePlatform([['/ACC/photos', () => ({ body: { id: 'p1', post_id: 'ACC_9' } })]]);
    expect(await PUBLISHERS.facebook.publishPost(ctx({ platform: 'facebook', fetch: one.fetchImpl, media: [img(1)] }))).toMatchObject({ externalPostId: 'ACC_9' });
    expect(form(one.seen[0]!).get('url')).toBe('https://storage.example/signed/posts/a/1.jpg');

    let n = 0;
    const many = fakePlatform([
      ['/ACC/photos', () => ({ body: { id: `ph${++n}` } })],
      ['/ACC/feed', () => ({ body: { id: 'ACC_10' } })],
    ]);
    const r = await PUBLISHERS.facebook.publishPost(ctx({ platform: 'facebook', fetch: many.fetchImpl, media: [img(1), img(2), img(3)] }));
    expect(r.kind).toBe('published');
    expect(many.seen.filter((s) => s.url.pathname.endsWith('/photos')).every((s) => form(s).get('published') === 'false')).toBe(true);
    const feed = form(many.seen.at(-1)!);
    expect([feed.get('attached_media[0]'), feed.get('attached_media[2]')]).toEqual(['{"media_fbid":"ph1"}', '{"media_fbid":"ph3"}']);
  });

  it('a 400 is the platform’s answer (refused, not retried); no Meta app is refused', async () => {
    const { fetchImpl } = fakePlatform([['/ACC/feed', () => ({ status: 400, body: { error: { message: 'bad' } } })]]);
    await expect(PUBLISHERS.facebook.publishPost(ctx({ platform: 'facebook', fetch: fetchImpl }))).rejects.toBeInstanceOf(PublishRefused);
    await expect(PUBLISHERS.facebook.publishPost(ctx({ platform: 'facebook', fetch: fetchImpl, meta: null }))).rejects.toThrow(/not set up/);
  });
});

describe('Instagram', () => {
  it('container → IN_PROGRESS → FINISHED → media_publish, with the permalink', async () => {
    let status = 'IN_PROGRESS';
    const { fetchImpl, seen } = fakePlatform([
      ['POST https://graph.instagram.com/v27.0/ACC/media_publish', () => ({ body: { id: 'IG1' } })],
      ['POST https://graph.instagram.com/v27.0/ACC/media', () => ({ body: { id: 'C1' } })],
      ['GET https://graph.instagram.com/v27.0/C1', () => ({ body: { status_code: status } })],
      ['GET https://graph.instagram.com/v27.0/IG1', () => ({ body: { permalink: 'https://instagram.com/p/x' } })],
    ]);
    // ADR 0118: Instagram's own login — no Meta app (no appsecret_proof), the account's token on graph.instagram.com.
    const start = await PUBLISHERS.instagram.publishPost(ctx({ platform: 'instagram', fetch: fetchImpl, media: [vid()], meta: null }));
    expect(start).toMatchObject({ kind: 'processing', state: { container: 'C1' } });
    expect(form(seen[0]!).has('appsecret_proof')).toBe(false);
    expect(Object.fromEntries(form(seen[0]!))).toMatchObject({ media_type: 'REELS', video_url: 'https://storage.example/signed/posts/a/v.mp4' });
    const state = (start as Extract<StepResult, { kind: 'processing' }>).state;
    expect(await PUBLISHERS.instagram.checkPublishStatus(ctx({ platform: 'instagram', fetch: fetchImpl, state }))).toMatchObject({ kind: 'processing', checkInMs: 60_000 });
    status = 'FINISHED';
    expect(await PUBLISHERS.instagram.checkPublishStatus(ctx({ platform: 'instagram', fetch: fetchImpl, state }))).toEqual({ kind: 'published', externalPostId: 'IG1', url: 'https://instagram.com/p/x' });
    expect(form(seen.find((s) => s.url.pathname.endsWith('/media_publish'))!).get('creation_id')).toBe('C1');
  });

  it('a carousel of photos: children marked, then the CAROUSEL container; ERROR is refused', async () => {
    let n = 0;
    const { fetchImpl, seen } = fakePlatform([
      ['/ACC/media', () => ({ body: { id: `c${++n}` } })],
      ['GET https://graph.instagram.com/v27.0/c3', () => ({ body: { status_code: 'ERROR' } })],
    ]);
    const start = await PUBLISHERS.instagram.publishPost(ctx({ platform: 'instagram', fetch: fetchImpl, media: [img(1), img(2)] }));
    expect(seen.slice(0, 2).every((s) => form(s).get('is_carousel_item') === 'true')).toBe(true);
    expect(Object.fromEntries(form(seen[2]!))).toMatchObject({ media_type: 'CAROUSEL', children: 'c1,c2' });
    await expect(PUBLISHERS.instagram.checkPublishStatus(ctx({ platform: 'instagram', fetch: fetchImpl, state: (start as { state: Record<string, unknown> }).state }))).rejects.toBeInstanceOf(PublishRefused);
  });
});

describe('LinkedIn', () => {
  const headersOk = (s: Seen) => s.headers.authorization === 'Bearer TOKEN' && s.headers['linkedin-version'] === '202611' && s.headers['x-restli-protocol-version'] === '2.0.0';

  it('a text post as the member, little-text escaped; the URN from x-restli-id', async () => {
    const { fetchImpl, seen } = fakePlatform([['POST https://api.linkedin.com/rest/posts', () => ({ status: 201, headers: { 'x-restli-id': 'urn:li:share:1' } })]]);
    const r = await PUBLISHERS.linkedin.publishPost(ctx({ platform: 'linkedin', fetch: fetchImpl, accountId: 'abc' }));
    expect(r).toEqual({ kind: 'published', externalPostId: 'urn:li:share:1', url: 'https://www.linkedin.com/feed/update/urn:li:share:1' });
    expect(headersOk(seen[0]!)).toBe(true);
    expect(JSON.parse(seen[0]!.body)).toMatchObject({ author: 'urn:li:person:abc', commentary: 'Open home Saturday \\(10am\\) \\#Pakenham', lifecycleState: 'PUBLISHED', visibility: 'PUBLIC' });
    expect(littleText('a_b*c')).toBe('a\\_b\\*c');
  });

  it('an organization author is used as given (Company Pages, ADR 0117 phase 2)', async () => {
    const { fetchImpl, seen } = fakePlatform([['/rest/posts', () => ({ status: 201, headers: { 'x-restli-id': 'urn:li:share:2' } })]]);
    await PUBLISHERS.linkedin.publishPost(ctx({ platform: 'linkedin', fetch: fetchImpl, accountId: 'urn:li:organization:5' }));
    expect(JSON.parse(seen[0]!.body).author).toBe('urn:li:organization:5');
  });

  it('a photo: initializeUpload, PUT the bytes, post with the image URN', async () => {
    const { fetchImpl, seen } = fakePlatform([
      ['/rest/images?action=initializeUpload', () => ({ body: { value: { uploadUrl: 'https://upload.linkedin.example/img', image: 'urn:li:image:9' } } })],
      ['PUT https://upload.linkedin.example/img', () => ({ status: 201 })],
      ['/rest/posts', () => ({ status: 201, headers: { 'x-restli-id': 'urn:li:share:3' } })],
    ]);
    expect(await PUBLISHERS.linkedin.publishPost(ctx({ platform: 'linkedin', fetch: fetchImpl, accountId: 'abc', media: [img(1)] }))).toMatchObject({ kind: 'published' });
    expect(JSON.parse(seen[2]!.body).content).toEqual({ media: { id: 'urn:li:image:9' } });
  });

  it('a video over ticks: initialize, parts (ETags kept in order), finalize, wait for AVAILABLE, then post', async () => {
    let status = 'PROCESSING';
    let part = 0;
    const { fetchImpl, seen } = fakePlatform([
      ['/rest/videos?action=initializeUpload', () => ({ body: { value: { video: 'urn:li:video:7', uploadToken: 'UT', uploadInstructions: [{ firstByte: 0, lastByte: 4_194_303, uploadUrl: 'https://up.example/1' }, { firstByte: 4_194_304, lastByte: 8_999_999, uploadUrl: 'https://up.example/2' }] } } })],
      ['PUT https://up.example/', () => ({ status: 200, headers: { etag: `"e${++part}"` } })],
      ['/rest/videos?action=finalizeUpload', () => ({ body: {} })],
      ['GET https://api.linkedin.com/rest/videos/', () => ({ body: { status } })],
      ['/rest/posts', () => ({ status: 201, headers: { 'x-restli-id': 'urn:li:ugcPost:4' } })],
    ]);
    const base = { platform: 'linkedin' as const, fetch: fetchImpl, accountId: 'abc', media: [vid()] };
    // A spent budget: one part per step, so the steps are visible.
    let r = await PUBLISHERS.linkedin.publishPost(ctx({ ...base, budgetMs: -1 }));
    expect(r).toMatchObject({ kind: 'processing', checkInMs: 0, state: { etags: ['"e1"'] } });
    r = await PUBLISHERS.linkedin.checkPublishStatus(ctx({ ...base, state: (r as { state: Record<string, unknown> }).state }));
    expect(r).toMatchObject({ kind: 'processing', state: { finalized: true, etags: ['"e1"', '"e2"'] } });
    const finalize = seen.find((s) => s.url.search === '?action=finalizeUpload')!;
    expect(JSON.parse(finalize.body)).toEqual({ finalizeUploadRequest: { video: 'urn:li:video:7', uploadToken: 'UT', uploadedPartIds: ['"e1"', '"e2"'] } });
    expect(seen.filter((s) => s.method === 'PUT').every((s) => !s.headers.authorization)).toBe(true);
    const st = (r as { state: Record<string, unknown> }).state;
    expect(await PUBLISHERS.linkedin.checkPublishStatus(ctx({ ...base, state: st }))).toMatchObject({ kind: 'processing', checkInMs: 60_000 });
    status = 'AVAILABLE';
    expect(await PUBLISHERS.linkedin.checkPublishStatus(ctx({ ...base, state: st }))).toMatchObject({ kind: 'published', externalPostId: 'urn:li:ugcPost:4' });
    status = 'PROCESSING_FAILED';
    await expect(PUBLISHERS.linkedin.checkPublishStatus(ctx({ ...base, state: st }))).rejects.toBeInstanceOf(PublishRefused);
  });
});

describe('TikTok', () => {
  const creator = (privacy = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY']) => ({ data: { privacy_level_options: privacy, comment_disabled: false, duet_disabled: true, stitch_disabled: false, creator_username: 'agent' }, error: { code: 'ok' } });

  it('unaudited: SELF_ONLY whatever was chosen; FILE_UPLOAD in one piece; then status until PUBLISH_COMPLETE', async () => {
    let status = 'PROCESSING_UPLOAD';
    const { fetchImpl, seen } = fakePlatform([
      ['/post/publish/creator_info/query/', () => ({ body: creator() })],
      ['/post/publish/video/init/', () => ({ body: { data: { publish_id: 'v_pub_1', upload_url: 'https://upload.tiktok.example/u' }, error: { code: 'ok' } } })],
      ['PUT https://upload.tiktok.example/u', () => ({ status: 201 })],
      ['/post/publish/status/fetch/', () => ({ body: { data: { status }, error: { code: 'ok' } } })],
    ]);
    const options = { privacyLevel: 'PUBLIC_TO_EVERYONE', allowComments: true, allowDuet: true };
    const r = await PUBLISHERS.tiktok.publishPost(ctx({ platform: 'tiktok', fetch: fetchImpl, media: [vid()], options }));
    expect(r).toMatchObject({ kind: 'processing', state: { publishId: 'v_pub_1', sent: 1, privacy: 'SELF_ONLY' } });
    const init = JSON.parse(seen[1]!.body);
    expect(init.post_info).toMatchObject({ privacy_level: 'SELF_ONLY', disable_comment: false, disable_duet: true, disable_stitch: true, brand_content_toggle: false, brand_organic_toggle: false });
    expect(init.source_info).toEqual({ source: 'FILE_UPLOAD', video_size: 9_000_000, chunk_size: 9_000_000, total_chunk_count: 1 });
    expect(seen[2]!.headers['content-range']).toBe('bytes 0-8999999/9000000');
    status = 'PUBLISH_COMPLETE';
    expect(await PUBLISHERS.tiktok.checkPublishStatus(ctx({ platform: 'tiktok', fetch: fetchImpl, media: [vid()], options, state: (r as { state: Record<string, unknown> }).state }))).toEqual({ kind: 'published', externalPostId: 'v_pub_1', url: null });
  });

  it('audited: the chosen privacy, if this account offers it; a chunked upload spans steps', async () => {
    const { fetchImpl, seen } = fakePlatform([
      ['/creator_info/query/', () => ({ body: creator(['FOLLOWER_OF_CREATOR', 'SELF_ONLY']) })],
      ['/video/init/', () => ({ body: { data: { publish_id: 'p2', upload_url: 'https://upload.tiktok.example/u' }, error: { code: 'ok' } } })],
      ['PUT https://upload.tiktok.example/u', () => ({ status: 206 })],
    ]);
    await expect(PUBLISHERS.tiktok.publishPost(ctx({ platform: 'tiktok', fetch: fetchImpl, media: [vid()], options: { privacyLevel: 'PUBLIC_TO_EVERYONE' }, tiktokAudited: true }))).rejects.toThrow(/does not offer that privacy/);
    const big = vid(25 * 1024 * 1024);
    const r = await PUBLISHERS.tiktok.publishPost(ctx({ platform: 'tiktok', fetch: fetchImpl, media: [big], options: { privacyLevel: 'FOLLOWER_OF_CREATOR' }, tiktokAudited: true, budgetMs: -1 }));
    expect(r).toMatchObject({ kind: 'processing', checkInMs: 0, state: { sent: 1, total: 2, privacy: 'FOLLOWER_OF_CREATOR' } });
    expect(seen.filter((s) => s.method === 'PUT').map((s) => s.headers['content-range'])).toEqual([`bytes 0-10485759/${25 * 1024 * 1024}`]);
  });

  it('FAILED and an error code in a 200 are refused', async () => {
    const { fetchImpl } = fakePlatform([['/creator_info/query/', () => ({ body: { data: {}, error: { code: 'spam_risk_too_many_posts' } } })]]);
    await expect(PUBLISHERS.tiktok.publishPost(ctx({ platform: 'tiktok', fetch: fetchImpl, media: [vid()], options: { privacyLevel: 'SELF_ONLY' } }))).rejects.toThrow(/spam_risk_too_many_posts/);
    const failed = fakePlatform([['/status/fetch/', () => ({ body: { data: { status: 'FAILED', fail_reason: 'duration_check_failed' }, error: { code: 'ok' } } })]]);
    await expect(PUBLISHERS.tiktok.checkPublishStatus(ctx({ platform: 'tiktok', fetch: failed.fetchImpl, media: [vid()], state: { publishId: 'p', total: 1, sent: 1, chunkSize: 1 } }))).rejects.toThrow(/duration_check_failed/);
  });
});

describe('the mock (INTEGRATIONS_STUB)', () => {
  const noFetch = (async () => {
    throw new Error('the mock must not call out');
  }) as unknown as Fetch;
  it('Facebook at once; the others after a processing delay; #mockfail is refused', async () => {
    let at = new Date('2026-12-15T00:00:00Z');
    const now = () => at;
    expect(await mockPublisher.publishPost(ctx({ platform: 'facebook', fetch: noFetch, now }))).toMatchObject({ kind: 'published' });
    const r = await mockPublisher.publishPost(ctx({ platform: 'instagram', fetch: noFetch, now, media: [img(1)] }));
    expect(r).toMatchObject({ kind: 'processing', checkInMs: MOCK_PROCESSING_MS });
    const state = (r as { state: Record<string, unknown> }).state;
    expect(await mockPublisher.checkPublishStatus(ctx({ platform: 'instagram', fetch: noFetch, now, state }))).toMatchObject({ kind: 'processing' });
    at = new Date(at.getTime() + MOCK_PROCESSING_MS);
    expect(await mockPublisher.checkPublishStatus(ctx({ platform: 'instagram', fetch: noFetch, now, state }))).toMatchObject({ kind: 'published', externalPostId: expect.stringMatching(/^mock_instagram_/) });
    await expect(mockPublisher.publishPost(ctx({ platform: 'linkedin', fetch: noFetch, caption: 'test #mockfail' }))).rejects.toBeInstanceOf(PublishRefused);
  });
});
