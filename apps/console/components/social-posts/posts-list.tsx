import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import { can } from '@repo/core/permissions';
import { listSocialPosts, type SocialPostView } from '@repo/core/social';
import { PLATFORM_LABEL } from '@repo/core/social/schema';
import styles from '@/components/contacts/contacts.module.css';
import local from './social-posts.module.css';
import { getConsoleDb } from '@/lib/db';
import type { ConsoleSession } from '@/lib/require-console-access';
import { PagePicker } from '@/components/social/page-picker';

export const STATUS_WORD: Record<string, string> = { draft: 'Draft', scheduled: 'Scheduled', publishing: 'Going out', published: 'Posted', failed: 'Failed' };
const OK_WORD: Record<string, string> = {
  connected_facebook: 'Page connected. It is offered in New post.',
  connected_linkedin: 'Company Page connected. It is offered in New post.',
  connected_instagram: 'Instagram account connected.',
  disconnected: 'Disconnected. It is no longer offered in New post.',
};
export const TARGET_WORD: Record<string, string> = { pending: 'waiting', processing: 'processing', published: 'posted', failed: 'failed' };

/**
 * Social posts (ADR 0117): the posts this person may see — their own, or every post for owners and admins — with
 * where each went and how it stands. One statement.
 */
export async function SocialPostsList({ session, basePath, searchParams }: { session: ConsoleSession; basePath: '/social-posts' | '/my-social-posts'; searchParams: Record<string, string | string[] | undefined> }) {
  const { actor } = session;
  const mayWrite = Boolean(actor.agencyId) && can(actor, 'social_post:create', { type: 'social_post', agencyId: actor.agencyId });
  // ADR 0118: the agency's Pages are chosen on the agency console by owners and admins; anyone chooses their own.
  const agencyPages = basePath === '/social-posts' && Boolean(actor.agencyId) && can(actor, 'social:manage', { type: 'social', agencyId: actor.agencyId });
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const add = one(searchParams.add);
  const ok = one(searchParams.ok);
  const error = one(searchParams.error);
  const posts = await listSocialPosts(getConsoleDb(), actor);
  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>Social posts</h1>
          <p className={styles.sub}>Write once, post to Facebook, Instagram, LinkedIn and TikTok. The AI can draft the caption; nothing is posted until you press Publish or Schedule.</p>
        </div>
        {mayWrite ? <div className={styles.headActions}><Link className={styles.btn} href={`${basePath}/new`}>New post</Link></div> : null}
      </div>
      {ok && OK_WORD[ok] ? <p role="status" className={styles.sub}>{OK_WORD[ok]}</p> : null}
      {error ? <p role="alert" className={styles.sub} style={{ color: 'var(--rose)' }}>{error}</p> : null}
      {mayWrite ? (
        <section className={styles.card} aria-label="Pages you post to">
          {agencyPages ? (
            <PagePicker
              actor={actor}
              owner="agency"
              platforms={['facebook', 'linkedin']}
              back={basePath}
              open={add === 'agency'}
              title="The agency’s Pages"
              none={<>None yet. Connect the agency’s Facebook Pages or LinkedIn Company Page under <Link href="/settings/integrations">Connectors</Link>, then choose them here.</>}
            />
          ) : null}
          <PagePicker
            actor={actor}
            owner="user"
            platforms={['facebook']}
            back={basePath}
            open={add === 'user'}
            title="Your own Facebook Pages"
            none={<>None yet. Connect your Facebook Pages under <Link href={basePath === '/social-posts' ? '/settings/integrations' : '/my-integrations'}>Connectors</Link>, then choose them here. Instagram, LinkedIn and TikTok need no choosing: connect them and they appear in New post.</>}
          />
        </section>
      ) : null}
      <section className={styles.card} aria-label="Posts">
        {posts.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No posts yet</p>
            <p className={styles.emptyHint}>Connect an account under Connectors (Facebook Pages are then chosen above), then write your first post.</p>
          </div>
        ) : (
          <table className={styles.table}>
            <thead><tr><th>When</th><th>Post</th><th>Where</th><th>Status</th></tr></thead>
            <tbody>{posts.map((p) => <Row key={p.id} p={p} basePath={basePath} />)}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Row({ p, basePath }: { p: SocialPostView; basePath: string }) {
  const at = p.publishedAt ?? p.scheduledFor ?? p.updatedAt;
  return (
    <tr>
      <td data-label="When"><LocalTime iso={at.toISOString()} /></td>
      <td data-label="Post">
        <Link href={`${basePath}/${p.id}`}>{p.caption.trim().slice(0, 90) || '(no caption)'}{p.caption.length > 90 ? '…' : ''}</Link>
        <div className={styles.sub}>{p.media.length ? `${p.media.length} ${p.media[0]!.kind === 'video' ? 'video' : p.media.length === 1 ? 'photo' : 'photos'}` : 'Text only'}{p.authorName ? ` · ${p.authorName}` : ''}{p.aiDrafted ? ' · drafted by AI' : ''}</div>
      </td>
      <td data-label="Where">
        <span className={local.targets}>
          {p.targets.map((t) => <span key={t.id} className={styles.chip} title={t.lastError ?? undefined}>{PLATFORM_LABEL[t.platform]}: {TARGET_WORD[t.status]}</span>)}
        </span>
      </td>
      <td data-label="Status">{STATUS_WORD[p.status]}</td>
    </tr>
  );
}
