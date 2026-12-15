'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition, type ChangeEvent } from 'react';
// The schema module, not the barrel: the barrel reaches the database client.
import {
  MAX_SOCIAL_PHOTOS,
  PLATFORM_LABEL,
  postProblems,
  SOCIAL_MEDIA_ACCEPT,
  SOCIAL_MEDIA_TYPES,
  TIKTOK_PRIVACY_LABEL,
  type SocialPostPlatform,
  type TikTokOptions,
} from '@repo/core/social/schema';
import { draftCaptionAction, previewSocialMediaAction, publishPostAction, saveSocialDraftAction, signSocialUploadAction } from '@/lib/social-post-actions';
import { MAX_EDGE, prepareImage, putSignedUpload } from '@/lib/upload-file';
import styles from '@/components/contacts/contacts.module.css';
import local from './social-posts.module.css';

/**
 * The post composer (ADR 0117). A client island because it uploads files and keeps a draft in hand; everything it
 * saves goes through Server Actions that ask can() in core. "Draft with AI" only fills the text box. Nothing leaves
 * until the person presses Publish now or Schedule — that press is the approval (CLAUDE.md #7).
 */

export type ComposerAccount = { ref: string; platform: SocialPostPlatform; name: string };
export type ComposerMedia = { key: string; kind: 'image' | 'video'; contentType: string; bytes: number; previewUrl: string | null };
export type TikTokInfo = { nickname: string; privacyOptions: string[]; commentDisabled: boolean; duetDisabled: boolean; stitchDisabled: boolean } | null;

type Target = { ref: string; options: Partial<TikTokOptions> };

export function Composer(props: {
  basePath: string;
  postId: string | null;
  initial: { caption: string; media: ComposerMedia[]; listingId: string | null; aiDrafted: boolean; targets: Target[] };
  accounts: ComposerAccount[];
  listings: { id: string; label: string }[];
  tiktokInfo: Record<string, TikTokInfo>;
  tiktokAudited: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [caption, setCaption] = useState(props.initial.caption);
  const [aiDrafted, setAiDrafted] = useState(props.initial.aiDrafted);
  const [media, setMedia] = useState<ComposerMedia[]>(props.initial.media);
  const [listingId, setListingId] = useState(props.initial.listingId ?? '');
  const [targets, setTargets] = useState<Target[]>(props.initial.targets);
  const [note, setNote] = useState('');
  const [when, setWhen] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const byRef = useMemo(() => new Map(props.accounts.map((a) => [a.ref, a])), [props.accounts]);
  const chosen = targets.filter((t) => byRef.has(t.ref));
  const platforms = [...new Set(chosen.map((t) => byRef.get(t.ref)!.platform))];
  const problems = postProblems(
    { caption, media },
    chosen.map((t) => ({ platform: byRef.get(t.ref)!.platform, options: t.options })),
    { audited: props.tiktokAudited },
  );

  const toggle = (ref: string, on: boolean) => setTargets((prev) => (on ? [...prev, { ref, options: {} }] : prev.filter((t) => t.ref !== ref)));
  const setOption = (ref: string, patch: Partial<TikTokOptions>) => setTargets((prev) => prev.map((t) => (t.ref === ref ? { ...t, options: { ...t.options, ...patch } } : t)));

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (!files.length) return;
    setError(null);
    setUploading(true);
    try {
      for (const picked of files.slice(0, MAX_SOCIAL_PHOTOS)) {
        // Photos are redrawn as JPEG, at most 1440 px wide (Instagram's widest), without their EXIF.
        const file = picked.type.startsWith('image/') ? await prepareImage(picked, MAX_EDGE.social, 'image/jpeg') : picked;
        const type = SOCIAL_MEDIA_TYPES[file.type.toLowerCase()];
        if (!type) throw new Error(`${picked.name}: JPEG photos, or MP4 or MOV videos`);
        const signed = await signSocialUploadAction({ type: file.type, size: file.size });
        if (!signed.ok) throw new Error(`${picked.name}: ${signed.error}`);
        await putSignedUpload(signed, file);
        const preview = await previewSocialMediaAction(signed.key);
        setMedia((prev) => [...prev, { key: signed.key, kind: type.kind, contentType: file.type, bytes: file.size, previewUrl: preview.ok ? preview.url : null }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The upload failed');
    } finally {
      setUploading(false);
    }
  }

  const draftInput = () => ({
    id: props.postId,
    caption,
    mediaKeys: media.map((m) => m.key),
    listingId: listingId || null,
    targets: chosen.map((t) => ({ ref: t.ref, options: t.options })),
    aiDrafted,
  });

  function save(then?: (id: string) => Promise<string | null>) {
    setError(null);
    setInfo(null);
    start(async () => {
      const saved = await saveSocialDraftAction(draftInput());
      if (!saved.ok) return setError(saved.error);
      const problem = then ? await then(saved.id) : null;
      if (problem) {
        setError(problem);
        if (!props.postId) router.replace(`${props.basePath}/${saved.id}`);
        return;
      }
      router.replace(`${props.basePath}/${saved.id}${then ? '' : '?saved=1'}`);
      router.refresh();
    });
  }

  const publish = (atIso: string | null) =>
    save(async (id) => {
      const r = await publishPostAction(id, atIso);
      return r.ok ? null : r.error;
    });

  function draftWithAi() {
    setError(null);
    setInfo(null);
    start(async () => {
      const r = await draftCaptionAction({ listingId: listingId || null, platforms, instruction: note });
      if (!r.ok) return setError(r.error);
      setCaption(r.caption);
      setAiDrafted(true);
      setInfo(r.bracketed ? `Drafted by AI. ${r.bracketed} figure${r.bracketed === 1 ? '' : 's'} it could not check ${r.bracketed === 1 ? 'is' : 'are'} marked [check this figure] — fix or remove before posting.` : 'Drafted by AI. Read it and change anything before you post.');
    });
  }

  const scheduleIso = when ? new Date(when).toISOString() : null;
  const disabled = busy || uploading;

  return (
    <div className={local.composer}>
      <section className={styles.card} aria-labelledby="compose-where">
        <div className={styles.section} style={{ borderTop: 0 }}>
          <h2 id="compose-where" className={styles.sectionTitle}>Post to</h2>
          {props.accounts.length === 0 ? (
            <p className={styles.emptyHint}>No accounts yet. Connect Facebook Pages, Instagram, LinkedIn or TikTok under Connectors; Facebook and LinkedIn Company Pages are then chosen on Social posts.</p>
          ) : (
            <div className={local.accounts}>
              {props.accounts.map((a) => {
                const t = targets.find((x) => x.ref === a.ref);
                const tiktok = a.platform === 'tiktok' ? props.tiktokInfo[a.ref] ?? null : null;
                return (
                  <div key={a.ref} className={local.account}>
                    <label className={styles.check}>
                      <input type="checkbox" checked={Boolean(t)} onChange={(e) => toggle(a.ref, e.target.checked)} disabled={disabled} />
                      <strong>{PLATFORM_LABEL[a.platform]}</strong> · {a.name}
                    </label>
                    {t && a.platform === 'tiktok' ? <TikTokOptionsBlock info={tiktok} options={t.options} audited={props.tiktokAudited} onChange={(p) => setOption(a.ref, p)} disabled={disabled} /> : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="compose-what">
        <div className={styles.section} style={{ borderTop: 0, display: 'grid', gap: '0.75rem' }}>
          <h2 id="compose-what" className={styles.sectionTitle}>What to post</h2>
          <label className={styles.field}>
            <span className={styles.label}>About (optional)</span>
            <select className={styles.select} value={listingId} onChange={(e) => setListingId(e.target.value)} disabled={disabled}>
              <option value="">Nothing in particular</option>
              {props.listings.map((l) => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
          </label>
          <div className={local.aiRow}>
            <input className={styles.input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="A note for the AI (optional): open home Saturday 10–10:30" aria-label="A note for the AI" disabled={disabled} />
            <button type="button" className={styles.btnGhost} onClick={draftWithAi} disabled={disabled || (!listingId && !note.trim())}>Draft with AI</button>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>
              Caption {aiDrafted ? <span className={styles.chip} title="The AI wrote the first draft">Drafted by AI</span> : null}
            </span>
            <textarea className={styles.textarea} rows={8} value={caption} maxLength={3000} onChange={(e) => setCaption(e.target.value)} disabled={disabled} />
            <span className={styles.hint}>{caption.length} characters{platforms.includes('instagram') || platforms.includes('tiktok') ? ' · Instagram and TikTok take up to 2,200' : ''}</span>
          </label>
          <div className={styles.field}>
            <span className={styles.label}>Photos or a video</span>
            <div className={local.media}>
              {media.map((m) => (
                <figure key={m.key} className={local.thumb}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private bucket's signed link, which next/image may not fetch. */}
                  {m.previewUrl ? (m.kind === 'image' ? <img src={m.previewUrl} alt="" /> : <video src={m.previewUrl} muted />) : <span className={styles.hint}>{m.kind}</span>}
                  <button type="button" className={styles.btnGhost} onClick={() => setMedia((prev) => prev.filter((x) => x.key !== m.key))} disabled={disabled} aria-label="Remove this file">Remove</button>
                </figure>
              ))}
            </div>
            <input type="file" accept={SOCIAL_MEDIA_ACCEPT + ',image/png,image/webp'} multiple onChange={onFiles} disabled={disabled} aria-label="Add photos or a video" />
            <span className={styles.hint}>{uploading ? 'Uploading…' : `Up to ${MAX_SOCIAL_PHOTOS} photos (sent as JPEG) or one MP4/MOV video up to 200 MB.`}</span>
          </div>
        </div>
      </section>

      {chosen.length ? (
        <section className={styles.card} aria-labelledby="compose-preview">
          <div className={styles.section} style={{ borderTop: 0 }}>
            <h2 id="compose-preview" className={styles.sectionTitle}>Preview</h2>
            <div className={local.previews}>
              {chosen.map((t) => {
                const a = byRef.get(t.ref)!;
                const limit = a.platform === 'instagram' || a.platform === 'tiktok' ? 2200 : 3000;
                return (
                  <article key={t.ref} className={local.preview}>
                    <header className={styles.hint}>{PLATFORM_LABEL[a.platform]} · {a.platform === 'tiktok' ? props.tiktokInfo[t.ref]?.nickname ?? a.name : a.name}</header>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a private bucket's signed link, which next/image may not fetch. */}
                    {media[0]?.previewUrl ? (media[0].kind === 'image' ? <img src={media[0].previewUrl} alt="" /> : <video src={media[0].previewUrl} muted controls />) : null}
                    {media.length > 1 ? <p className={styles.hint}>+{media.length - 1} more</p> : null}
                    <p className={local.previewText}>{caption.slice(0, limit) || <span className={styles.hint}>No caption</span>}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {problems.length && chosen.length ? (
        <ul className={styles.error} aria-live="polite">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      ) : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {info ? <p role="status" className={styles.sub}>{info}</p> : null}

      <div className={local.actions}>
        <button type="button" className={styles.btnGhost} onClick={() => save()} disabled={disabled}>Save draft</button>
        <span className={local.spacer} />
        <label className={styles.field}>
          <span className={styles.hint}>Schedule for (your computer’s time)</span>
          <input type="datetime-local" className={styles.input} value={when} onChange={(e) => setWhen(e.target.value)} disabled={disabled} />
        </label>
        <button type="button" className={styles.btnGhost} onClick={() => publish(scheduleIso)} disabled={disabled || !scheduleIso || problems.length > 0}>Schedule</button>
        <button type="button" className={styles.btn} onClick={() => publish(null)} disabled={disabled || problems.length > 0}>Publish now</button>
      </div>
      {platforms.includes('tiktok') ? <p className={styles.hint}>By posting, you agree to TikTok’s Music Usage Confirmation. TikTok may take a few minutes to process the video.</p> : null}
    </div>
  );
}

/**
 * TikTok's required choices (content sharing guidelines): the creator's nickname, who can see it (no default; only
 * what creator_info offers, and only "Only me" until the app is audited), interactions off until switched on and
 * greyed out where the account has them off, and the commercial content disclosure.
 */
function TikTokOptionsBlock({ info, options, audited, onChange, disabled }: { info: TikTokInfo; options: Partial<TikTokOptions>; audited: boolean; onChange: (p: Partial<TikTokOptions>) => void; disabled: boolean }) {
  if (!info) return <p className={styles.error}>TikTok could not be asked about this account just now. Reload the page before posting to it.</p>;
  const offered = info.privacyOptions.filter((p) => audited || p === 'SELF_ONLY') as (keyof typeof TIKTOK_PRIVACY_LABEL)[];
  return (
    <div className={local.tiktok}>
      <p className={styles.hint}>Posting as <strong>{info.nickname}</strong>{audited ? '' : ' · Until TikTok approves this app, posts are visible only to you.'}</p>
      <label className={styles.field}>
        <span className={styles.label}>Who can see this video</span>
        <select className={styles.select} value={options.privacyLevel ?? ''} onChange={(e) => onChange({ privacyLevel: (e.target.value || null) as TikTokOptions['privacyLevel'] })} disabled={disabled} required>
          <option value="" disabled>Choose…</option>
          {offered.map((p) => <option key={p} value={p}>{TIKTOK_PRIVACY_LABEL[p]}</option>)}
        </select>
      </label>
      <div className={styles.checks}>
        <label className={styles.check}><input type="checkbox" checked={Boolean(options.allowComments)} onChange={(e) => onChange({ allowComments: e.target.checked })} disabled={disabled || info.commentDisabled} /> Allow comments</label>
        <label className={styles.check}><input type="checkbox" checked={Boolean(options.allowDuet)} onChange={(e) => onChange({ allowDuet: e.target.checked })} disabled={disabled || info.duetDisabled} /> Allow Duet</label>
        <label className={styles.check}><input type="checkbox" checked={Boolean(options.allowStitch)} onChange={(e) => onChange({ allowStitch: e.target.checked })} disabled={disabled || info.stitchDisabled} /> Allow Stitch</label>
      </div>
      <div className={styles.checks}>
        <label className={styles.check}><input type="checkbox" checked={Boolean(options.yourBrand)} onChange={(e) => onChange({ yourBrand: e.target.checked })} disabled={disabled} /> Promotes your own business</label>
        <label className={styles.check}><input type="checkbox" checked={Boolean(options.brandedContent)} onChange={(e) => onChange({ brandedContent: e.target.checked })} disabled={disabled} /> Branded content (paid by someone else)</label>
      </div>
    </div>
  );
}
