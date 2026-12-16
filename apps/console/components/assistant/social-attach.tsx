'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { MAX_SOCIAL_PHOTOS, SOCIAL_MEDIA_TYPES } from '@repo/core/social/schema';
import { signSocialUploadAction } from '@/lib/social-post-actions';
import { MAX_EDGE, prepareImage, putSignedUpload } from '@/lib/upload-file';
import styles from './assistant-home.module.css';

/**
 * ADR 0119: the Social Media Control chat's paperclip. Uploads to the private social bucket exactly as the composer
 * does (photos redrawn as JPEG), then types `[photo: <key>]` / `[video: <key>]` into the message for the person to
 * send. The server checks every key again before a card can use it.
 */
export function SocialAttach({ onAttached, disabled }: { onAttached: (lines: string) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (!files.length) return;
    setError(null);
    setUploading(true);
    const lines: string[] = [];
    try {
      for (const picked of files.slice(0, MAX_SOCIAL_PHOTOS)) {
        const file = picked.type.startsWith('image/') ? await prepareImage(picked, MAX_EDGE.social, 'image/jpeg') : picked;
        const type = SOCIAL_MEDIA_TYPES[file.type.toLowerCase()];
        if (!type) throw new Error(`${picked.name}: photos, or MP4 or MOV videos`);
        const signed = await signSocialUploadAction({ type: file.type, size: file.size });
        if (!signed.ok) throw new Error(`${picked.name}: ${signed.error}`);
        await putSignedUpload(signed, file);
        lines.push(`[${type.kind === 'video' ? 'video' : 'photo'}: ${signed.key}]`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The upload failed');
    } finally {
      // What did arrive is still offered, even when a later file failed.
      if (lines.length) onAttached(lines.join('\n'));
      setUploading(false);
    }
  }

  return (
    <>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden onChange={onFiles} />
      <button type="button" className={styles.attach} onClick={() => input.current?.click()} disabled={disabled || uploading} aria-label="Attach photos or a video">
        <span className={styles.glyph} aria-hidden>
          {uploading ? 'progress_activity' : 'attach_file'}
        </span>
      </button>
      {uploading ? <span className={styles.hint} role="status">Uploading…</span> : null}
      {error ? <span className={styles.hint} role="alert">{error}</span> : null}
    </>
  );
}
