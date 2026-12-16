import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import type { TokenKeys } from '../integrations/crypto';
import { isStubToken, stubEnabled } from '../integrations/oauth';
import { call, type Fetch } from '../integrations/provider-http';
import { withAccessToken } from '../integrations/tokens';
import { TIKTOK_API, tiktokError } from '../integrations/tiktok-oauth';

/**
 * ADR 0117: what TikTok says about an account right now (creator_info), for the composer. TikTok's content sharing
 * guidelines ask the post page to call it each time it renders: show the creator's nickname, offer only the privacy
 * levels it lists (no default), and grey out interactions the account has switched off. Asked as the person
 * (`integration:use`). Null when TikTok cannot be asked — the composer then says so and Publish waits.
 */
export type TikTokCreatorInfo = {
  nickname: string;
  username: string | null;
  privacyOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxDurationSec: number | null;
};

export async function tiktokCreatorInfo(db: Db, keys: TokenKeys, actor: Actor, accountId: string, deps: { env?: NodeJS.ProcessEnv; fetch?: Fetch } = {}): Promise<TikTokCreatorInfo | null> {
  try {
    return await withAccessToken(db, keys, actor, accountId, { env: deps.env, fetch: deps.fetch }, async (token) => {
      if (isStubToken(token)) {
        if (!stubEnabled(deps.env)) return null;
        return { nickname: 'Test TikTok (stub)', username: 'test.stub', privacyOptions: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'], commentDisabled: false, duetDisabled: false, stitchDisabled: false, maxDurationSec: 600 };
      }
      const r = await call(deps.fetch ?? fetch, 'TikTok', `${TIKTOK_API}/post/publish/creator_info/query/`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' } });
      if (tiktokError(r.json)) return null;
      const d = (r.json?.data ?? {}) as Record<string, unknown>;
      return {
        nickname: typeof d.creator_nickname === 'string' ? d.creator_nickname : 'This TikTok account',
        username: typeof d.creator_username === 'string' ? d.creator_username : null,
        privacyOptions: Array.isArray(d.privacy_level_options) ? d.privacy_level_options.map(String) : [],
        commentDisabled: d.comment_disabled === true,
        duetDisabled: d.duet_disabled === true,
        stitchDisabled: d.stitch_disabled === true,
        maxDurationSec: typeof d.max_video_post_duration_sec === 'number' ? d.max_video_post_duration_sec : null,
      };
    });
  } catch {
    return null;
  }
}
