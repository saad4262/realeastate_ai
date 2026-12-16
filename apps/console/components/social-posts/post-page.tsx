import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '@repo/ui';
import { can } from '@repo/core/permissions';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { getSocialPost, listListingChoices, listPostingAccounts, signSocialRead, SocialError, tiktokCreatorInfo, type SocialPostView } from '@repo/core/social';
import { PLATFORM_LABEL, tiktokAudited } from '@repo/core/social/schema';
import styles from '@/components/contacts/contacts.module.css';
import local from './social-posts.module.css';
import { Composer, type ComposerMedia, type TikTokInfo } from './composer';
import { PostButtons, RefreshWhileWorking } from './post-buttons';
import { STATUS_WORD, TARGET_WORD } from './posts-list';
import { getConsoleDb } from '@/lib/db';
import type { ConsoleSession } from '@/lib/require-console-access';

/**
 * One social post (ADR 0117): the composer while it is a draft (or failed with nothing out yet), otherwise where it
 * went and how each account stands. `id` "new" starts a draft. TikTok's creator_info is asked on every render, as
 * TikTok's guidelines require.
 */
export async function SocialPostPage({ session, basePath, id, saved }: { session: ConsoleSession; basePath: string; id: string; saved: boolean }) {
  const { actor } = session;
  const db = getConsoleDb();
  if (!actor.agencyId || !can(actor, 'social_post:create', { type: 'social_post', agencyId: actor.agencyId })) {
    return <div className={styles.wrap}><h1 className={styles.title}>Social posts</h1><p className={styles.sub}>Your role cannot write social posts.</p></div>;
  }
  let post: SocialPostView | null = null;
  if (id !== 'new') {
    try {
      post = await getSocialPost(db, actor, id);
    } catch (err) {
      if (err instanceof SocialError) notFound();
      throw err;
    }
  }
  const media: ComposerMedia[] = await Promise.all(
    (post?.media ?? []).map(async (m) => ({ ...m, previewUrl: await signSocialRead(m.key, 3600).catch(() => null) })),
  );
  const editable = !post || (post.mayManage && (post.status === 'draft' || (post.status === 'failed' && !post.targets.some((t) => t.status === 'published'))));
  const back = <p className={styles.sub}><Link href={basePath}>← Social posts</Link></p>;

  if (!editable && post) {
    const working = post.status === 'publishing' || (post.status === 'scheduled' && post.scheduledFor && post.scheduledFor.getTime() <= Date.now());
    return (
      <div className={styles.wrap}>
        {back}
        <div className={styles.head}>
          <div className={styles.headText}>
            <h1 className={styles.title}>{STATUS_WORD[post.status]}</h1>
            <p className={styles.sub}>
              {post.status === 'scheduled' && post.scheduledFor ? <>Goes out <LocalTime iso={post.scheduledFor.toISOString()} />. </> : null}
              {post.approvedAt ? <>Approved <LocalTime iso={post.approvedAt.toISOString()} />{post.authorName ? ` · written by ${post.authorName}` : ''}{post.aiDrafted ? ' · caption drafted by AI' : ''}.</> : null}
            </p>
          </div>
        </div>
        {working ? <RefreshWhileWorking /> : null}
        <section className={styles.card} aria-label="The post">
          <div className={styles.section} style={{ borderTop: 0, display: 'grid', gap: '0.75rem' }}>
            <p className={local.caption}>{post.caption || <span className={styles.hint}>No caption</span>}</p>
            {media.length ? (
              <div className={local.media}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a private bucket's signed link, which next/image may not fetch. */}
                {media.map((m) => <figure key={m.key} className={local.thumb}>{m.previewUrl ? (m.kind === 'image' ? <img src={m.previewUrl} alt="" /> : <video src={m.previewUrl} muted controls />) : null}</figure>)}
              </div>
            ) : null}
          </div>
        </section>
        <section className={styles.card} aria-label="Where it went">
          <table className={styles.table}>
            <thead><tr><th>Platform</th><th>Account</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {post.targets.map((t) => (
                <tr key={t.id}>
                  <td data-label="Platform">{PLATFORM_LABEL[t.platform]}</td>
                  <td data-label="Account">{t.accountName ?? 'Disconnected'}</td>
                  <td data-label="Status">{TARGET_WORD[t.status]}{t.status === 'failed' && t.lastError ? <div className={styles.sub}>{t.lastError}</div> : null}{t.status === 'processing' ? <div className={styles.sub}>The platform is processing it; this page updates by itself.</div> : null}</td>
                  <td>{t.url ? <a href={t.url} target="_blank" rel="noopener noreferrer">Open ↗</a> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        {post.mayManage ? <PostButtons postId={post.id} status={post.status} basePath={basePath} /> : null}
      </div>
    );
  }

  const keys = tokenKeysFromEnv();
  const [accounts, listings] = await Promise.all([listPostingAccounts(db, actor), listListingChoices(db, actor)]);
  const tiktokRefs = accounts.filter((a) => a.platform === 'tiktok').map((a) => a.ref);
  const infos = await Promise.all(tiktokRefs.map(async (ref) => [ref, keys ? await tiktokCreatorInfo(db, keys, actor, ref.slice('account:'.length)) : null] as const));
  const tiktokInfo: Record<string, TikTokInfo> = Object.fromEntries(infos);

  return (
    <div className={styles.wrap}>
      {back}
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>{post ? (post.status === 'failed' ? 'Failed — edit and post again' : 'Draft') : 'New post'}</h1>
          <p className={styles.sub}>Nothing is posted until you press Publish now or Schedule.{saved ? ' Draft saved.' : ''}</p>
        </div>
      </div>
      {post?.status === 'failed' ? (
        <ul className={styles.error}>{post.targets.filter((t) => t.status === 'failed').map((t) => <li key={t.id}>{PLATFORM_LABEL[t.platform]}: {t.lastError ?? 'failed'}</li>)}</ul>
      ) : null}
      <Composer
        basePath={basePath}
        postId={post?.id ?? null}
        initial={{
          caption: post?.caption ?? '',
          media,
          listingId: post?.listingId ?? null,
          aiDrafted: post?.aiDrafted ?? false,
          targets: (post?.targets ?? []).filter((t) => t.ref).map((t) => ({ ref: t.ref!, options: t.options })),
        }}
        accounts={accounts.map((a) => ({ ref: a.ref, platform: a.platform, name: a.name }))}
        listings={listings}
        tiktokInfo={tiktokInfo}
        tiktokAudited={tiktokAudited()}
      />
      {post?.mayManage ? <PostButtons postId={post.id} status={post.status} basePath={basePath} /> : null}
    </div>
  );
}
