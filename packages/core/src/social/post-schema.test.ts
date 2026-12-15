import { describe, expect, it } from 'vitest';
import { newSocialKey, postProblems, socialKeyBelongsTo } from './post-schema';
import { tiktokChunks } from './publishers';

/** ADR 0117: what may be published where — the composer and publishSocialPost ask the same function. */

const photo = { kind: 'image' as const, bytes: 1000 };
const video = { kind: 'video' as const, bytes: 5_000_000 };
const AGENCY = '11111111-1111-4111-8111-111111111111';

describe('postProblems', () => {
  it('needs an account and something to say', () => {
    expect(postProblems({ caption: '', media: [] }, [])).toEqual(['Choose at least one account to post to.', 'Write something or add a photo or video.']);
    expect(postProblems({ caption: 'Open home Saturday', media: [] }, [{ platform: 'facebook' }])).toEqual([]);
  });

  it('Instagram needs media and at most 30 hashtags and 2,200 characters', () => {
    expect(postProblems({ caption: 'Hi', media: [] }, [{ platform: 'instagram' }])).toContain('Instagram needs a photo or a video.');
    const tags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' ');
    expect(postProblems({ caption: tags, media: [photo] }, [{ platform: 'instagram' }])).toContain('Instagram takes up to 30 hashtags.');
    expect(postProblems({ caption: 'x'.repeat(2201), media: [photo] }, [{ platform: 'instagram' }])[0]).toMatch(/Instagram takes up to 2200 characters/);
    expect(postProblems({ caption: 'x'.repeat(2201), media: [] }, [{ platform: 'facebook' }])).toEqual([]);
  });

  it('photos or one video, never both; LinkedIn one photo; TikTok one video', () => {
    expect(postProblems({ caption: 'a', media: [photo, video] }, [{ platform: 'facebook' }])).toContain('A post has photos or one video, not both.');
    expect(postProblems({ caption: 'a', media: [photo, photo] }, [{ platform: 'linkedin' }])).toContain('LinkedIn: one photo or one video a post in this version.');
    expect(postProblems({ caption: 'a', media: [photo] }, [{ platform: 'tiktok', options: { privacyLevel: 'SELF_ONLY' } }])).toContain('TikTok needs one video (photo posts are not available yet).');
  });

  it('TikTok: privacy chosen with no default; only "Only me" until the app is audited; branded content never private', () => {
    const post = { caption: 'Tour', media: [video] };
    expect(postProblems(post, [{ platform: 'tiktok', options: {} }])).toEqual(['TikTok: choose who can see the video.']);
    expect(postProblems(post, [{ platform: 'tiktok', options: { privacyLevel: 'PUBLIC_TO_EVERYONE' } }])).toEqual(['TikTok: until TikTok approves this app, videos can only be posted as “Only me”.']);
    expect(postProblems(post, [{ platform: 'tiktok', options: { privacyLevel: 'PUBLIC_TO_EVERYONE' } }], { audited: true })).toEqual([]);
    expect(postProblems(post, [{ platform: 'tiktok', options: { privacyLevel: 'SELF_ONLY' } }])).toEqual([]);
    expect(postProblems(post, [{ platform: 'tiktok', options: { privacyLevel: 'SELF_ONLY', brandedContent: true } }])).toContain('TikTok: branded content cannot be private.');
    expect(postProblems(post, [{ platform: 'tiktok', options: { privacyLevel: 'SELF_ONLY', extra: 1 } }])).toContain('TikTok’s settings are not valid. Choose them again.');
  });
});

describe('media keys', () => {
  it('belong to one agency, in one shape', () => {
    const key = newSocialKey(AGENCY, 'image/jpeg');
    expect(key).toMatch(new RegExp(`^posts/${AGENCY}/[0-9a-f-]{36}\\.jpg$`));
    expect(socialKeyBelongsTo(key, AGENCY)).toBe(true);
    expect(socialKeyBelongsTo(key, '22222222-2222-4222-8222-222222222222')).toBe(false);
    expect(socialKeyBelongsTo(`posts/${AGENCY}/../x.jpg`, AGENCY)).toBe(false);
    expect(socialKeyBelongsTo(`listings/${AGENCY}/${AGENCY}.jpg`, AGENCY)).toBe(false);
    expect(() => newSocialKey(AGENCY, 'image/png')).toThrow();
  });
});

describe('tiktokChunks', () => {
  it('one piece up to 20 MB, else 10 MB chunks with the remainder in the last', () => {
    expect(tiktokChunks(5_000_000)).toEqual({ chunkSize: 5_000_000, total: 1 });
    expect(tiktokChunks(20 * 1024 * 1024)).toEqual({ chunkSize: 20 * 1024 * 1024, total: 1 });
    expect(tiktokChunks(25 * 1024 * 1024)).toEqual({ chunkSize: 10 * 1024 * 1024, total: 2 });
  });
});
