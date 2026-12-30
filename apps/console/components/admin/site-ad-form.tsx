'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { saveSiteAdAction, signSiteAdUploadAction } from '@/lib/site-ad-actions';
import { MAX_EDGE, prepareImage, putSignedUpload } from '@/lib/upload-file';
import styles from './admin.module.css';
import os from './os.module.css';

type Ad = {
  imageKey: string | null;
  imageUrl: string | null;
  linkUrl: string;
  alt: string;
  live: boolean;
};

/** One ad slot (ADR 0147): pick an image (uploaded straight to storage), its link and alt text, live or not, Save. */
export function SiteAdForm({ slot, initial }: { slot: number; initial: Ad }) {
  const [ad, setAd] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setBusy(true);
    setNote(null);
    try {
      const file = await prepareImage(picked, MAX_EDGE.listingPhoto);
      const signed = await signSiteAdUploadAction({ type: file.type, size: file.size });
      if (!signed.ok) throw new Error(signed.error);
      await putSignedUpload(signed, file);
      setAd((a) => ({ ...a, imageKey: signed.key, imageUrl: URL.createObjectURL(file) }));
      setNote({ ok: true, text: 'Image uploaded. Save to put it on the site.' });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : 'The upload failed' });
    } finally {
      setBusy(false);
    }
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await saveSiteAdAction({
      slot,
      imageKey: ad.imageKey,
      linkUrl: ad.linkUrl,
      alt: ad.alt,
      live: ad.live,
    });
    setNote(
      result.ok
        ? {
            ok: true,
            text: ad.live
              ? 'Saved. It is live on the site.'
              : 'Saved. The slot shows its placeholder.',
          }
        : { ok: false, text: result.error },
    );
    setBusy(false);
  }

  const id = `ad-${slot}`;
  return (
    <form
      className={os.card}
      onSubmit={onSave}
      aria-labelledby={`${id}-h`}
      style={{ display: 'grid', gap: 12 }}
    >
      <h2 id={`${id}-h`} style={{ margin: 0, fontSize: 14 }}>
        AD {slot} {ad.live ? '· Live' : '· Not live'}
      </h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <div
          style={{
            width: 240,
            height: 96,
            borderRadius: 8,
            border: '1px solid var(--os-border)',
            overflow: 'hidden',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {ad.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a just-picked blob: preview, which next/image cannot load
            <img
              src={ad.imageUrl}
              alt={ad.alt || `Ad ${slot} image`}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <span className={os.lede}>No image</span>
          )}
        </div>
        <div style={{ display: 'grid', gap: 8, flex: '1 1 320px' }}>
          <label className={os.lede} htmlFor={`${id}-file`}>
            Image (shown 1:2.5, about 400 × 160)
          </label>
          <input
            id={`${id}-file`}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={onFile}
            disabled={busy}
          />
          <label className={os.lede} htmlFor={`${id}-link`}>
            Link (opens when clicked)
          </label>
          <input
            id={`${id}-link`}
            className={styles.input}
            type="url"
            placeholder="https://"
            value={ad.linkUrl}
            onChange={(e) => setAd({ ...ad, linkUrl: e.target.value })}
            maxLength={500}
          />
          <label className={os.lede} htmlFor={`${id}-alt`}>
            Alt text (read out by screen readers)
          </label>
          <input
            id={`${id}-alt`}
            className={styles.input}
            value={ad.alt}
            onChange={(e) => setAd({ ...ad, alt: e.target.value })}
            maxLength={120}
          />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={ad.live}
              onChange={(e) => setAd({ ...ad, live: e.target.checked })}
            />{' '}
            Live on the site
          </label>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button type="submit" className={styles.btn} disabled={busy}>
          {busy ? 'Working…' : 'Save'}
        </button>
        {ad.imageKey ? (
          <button
            type="button"
            className={styles.btn}
            disabled={busy}
            onClick={() => setAd({ ...ad, imageKey: null, imageUrl: null, live: false })}
          >
            Remove image
          </button>
        ) : null}
        {note ? (
          <span
            role={note.ok ? 'status' : 'alert'}
            style={{ fontSize: 13, color: note.ok ? 'var(--os-muted)' : 'var(--rose)' }}
          >
            {note.text}
          </span>
        ) : null}
      </div>
    </form>
  );
}
