'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Icon, Glyph } from './icons';

/** The listing page's small interactive pieces (DETAIL-PAGES-PLAN step 2). Everything else on the page is server-drawn. */

/** The phone's share sheet where there is one; otherwise the link is copied. */
export function ShareButton({ title, iconOnly = false, className = 'size-4' }: { title: string; /** The Stitch detail pages' bare icon. */ iconOnly?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      // A dismissed sheet rejects; that is the visitor's choice, not an error.
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }
  if (iconOnly) {
    return (
      <button type="button" onClick={share} aria-label={copied ? 'Link copied' : 'Share'} title={copied ? 'Link copied' : 'Share'} className="inline-flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-ink-soft hover:text-ink">
        <Glyph name={copied ? 'check' : 'ios_share'} className={className} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex cursor-pointer flex-col items-center gap-0.5 border-0 bg-transparent p-0 font-[inherit] text-label-sm text-ink-soft transition-colors hover:text-ink"
    >
      <Icon name="share" className="size-[18px]" />
      <span aria-live="polite">{copied ? 'Copied' : 'Share'}</span>
    </button>
  );
}

/**
 * An agent's number, shown on click. Its first digits are visible so a buyer can tell a mobile from an office line;
 * the rest is one tap away and then a `tel:` link.
 */
export function RevealPhone({ phone, name }: { phone: string; name: string }) {
  const [shown, setShown] = useState(false);
  const chip = 'mt-1 inline-flex items-center gap-1 rounded-sm border border-line-strong px-2 py-0.5 text-label-sm text-ink';
  if (shown) {
    return (
      <a href={`tel:${phone.replace(/\s+/g, '')}`} className={`${chip} hover:border-brand hover:text-brand`}>
        <Icon name="phone" className="size-3" />
        {phone}
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      aria-label={`Show ${name}'s phone number`}
      className={`${chip} cursor-pointer bg-card font-[inherit] hover:bg-sunken`}
    >
      {phone.replace(/\s+/g, '').slice(0, 8)}...
    </button>
  );
}

/** The description, a few lines until asked for the rest. */
export function ReadMore({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={open ? '' : 'line-clamp-5'}>{children}</div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-3 inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-[inherit] text-body-sm font-medium text-info hover:underline"
      >
        {open ? 'Show less' : 'Read more'}
        <Icon name="chevronDown" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
    </>
  );
}

/**
 * "Back to results": the visitor's own search when they came from one on this site, otherwise the search this
 * listing belongs to. A history step keeps their filters and scroll position, which a rebuilt link cannot.
 * `round`: the Find agents design's icon-only circle.
 */
export function BackToResults({ fallback, round = false }: { fallback: string; round?: boolean }) {
  const router = useRouter();
  return (
    <Link
      href={fallback}
      onClick={(e) => {
        const fromHere = document.referrer && new URL(document.referrer).origin === window.location.origin;
        if (fromHere && window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
      aria-label={round ? 'Go back' : undefined}
      className={round
        ? 'inline-flex size-8 items-center justify-center rounded-full border border-line bg-card text-ink/80 shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors hover:border-line-strong hover:bg-canvas hover:text-ink'
        : 'inline-flex items-center gap-1 font-medium text-info hover:underline'}
    >
      {round ? <Glyph name="arrow_back" className="size-[18px]" /> : <Icon name="arrowLeft" className="size-3.5" />}
      {round ? null : 'Back to results'}
    </Link>
  );
}
