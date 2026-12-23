'use client';

import { useRef, useState, useTransition, type FormEvent } from 'react';
import type { AgentLeadTarget } from '@repo/core/leads';
import { sendAgentLeadAction } from '../lib/enquiry-action';
import { Glyph } from './icons';

const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'] as const;

/**
 * "Enquire" and "Request a free appraisal" on an agent's or agency's card (DETAIL-PAGES-PLAN step 5): a dialog that
 * sends a real lead to that agent or agency. The address is asked for because a lead belongs to a property.
 */
export function AgentLeadButton({
  target,
  to,
  kind,
  suburb,
  state,
  look = kind === 'appraisal' ? 'solid' : 'outline',
  className = 'min-w-[140px] px-4 py-2 text-body-sm font-semibold',
}: {
  target: AgentLeadTarget;
  /** Who it goes to, as the card names them. */
  to: string;
  kind: 'enquiry' | 'appraisal';
  /** The searched suburb, to start the address with. */
  suburb?: string;
  state?: string;
  look?: 'solid' | 'outline';
  /** Size and type, in place of the default (the Stitch detail pages' 12px buttons). */
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [busy, start] = useTransition();
  const label = kind === 'appraisal' ? 'Request a free appraisal' : 'Enquire';

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    start(async () => {
      const result = await sendAgentLeadAction(target, { ...data, kind, phone: data.phone || undefined, unit: data.unit || undefined });
      if (result.ok) {
        setSent(true);
        setError(null);
        dialog.current?.close();
      } else {
        setError({ text: result.error, field: result.field });
      }
    });
  }

  const field = 'w-full rounded-md border border-line bg-canvas px-3 py-2 text-body-md text-ink focus:border-brand focus:outline-none';
  const bad = (name: string) => (error?.field === name ? ' border-brand' : '');
  const button =
    look === 'solid'
      ? sent ? 'border border-transparent bg-success text-white' : 'border border-transparent bg-brand text-brand-ink hover:bg-brand-deep'
      : sent ? 'border border-success text-success bg-card' : 'border border-line-strong bg-card text-ink hover:bg-sunken';

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={`relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg font-[inherit] transition-colors ${className} ${button}`}
      >
        <Glyph name={sent ? 'check' : 'mail'} className="size-[15px]" />
        {sent ? (kind === 'appraisal' ? 'Appraisal requested' : 'Enquiry sent') : label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${kind}-title`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line bg-card p-0 text-ink shadow-float backdrop:bg-black/40"
      >
        <form onSubmit={submit} className="grid gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id={`${kind}-title`} className="m-0 text-headline-md font-semibold text-ink">{label}</h2>
              <p className="m-0 mt-0.5 text-body-sm text-ink-soft">Your message goes to {to}.</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="cursor-pointer rounded-full border-0 bg-transparent p-1 text-ink-soft hover:bg-sunken">
              ×
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-label-md text-ink-soft">Name<input name="name" required minLength={2} maxLength={120} autoComplete="name" className={field + bad('name')} /></label>
            <label className="grid gap-1 text-label-md text-ink-soft">Email<input name="email" type="email" required maxLength={200} autoComplete="email" className={field + bad('email')} /></label>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-2">Phone (optional)<input name="phone" type="tel" maxLength={40} autoComplete="tel" className={field} /></label>
          </div>
          <fieldset className="m-0 grid gap-3 border-0 p-0 sm:grid-cols-6">
            <legend className="mb-1 p-0 text-label-md font-semibold text-ink">{kind === 'appraisal' ? 'The home to appraise' : 'The property this is about'}</legend>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-1">Unit<input name="unit" maxLength={32} className={field} /></label>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-1">Number<input name="streetNumber" required maxLength={32} className={field + bad('streetNumber')} /></label>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-4">Street<input name="street" required maxLength={200} autoComplete="address-line1" className={field + bad('street')} /></label>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-3">Suburb<input name="suburb" required defaultValue={suburb ?? ''} maxLength={120} className={field + bad('suburb')} /></label>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-1">State
              <select name="state" required defaultValue={state && (STATES as readonly string[]).includes(state) ? state : 'VIC'} className={field}>
                {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-label-md text-ink-soft sm:col-span-2">Postcode<input name="postcode" required inputMode="numeric" pattern="\d{4}" maxLength={4} className={field + bad('postcode')} /></label>
          </fieldset>
          <label className="grid gap-1 text-label-md text-ink-soft">Message
            <textarea
              name="message"
              required
              minLength={10}
              maxLength={2000}
              rows={3}
              defaultValue={kind === 'appraisal' ? "I'd like a free appraisal of my home." : "I'd like to talk to you about a property."}
              className={`${field} resize-y${bad('message')}`}
            />
          </label>
          {error ? <p role="alert" className="m-0 text-body-sm text-brand-text">{error.text}</p> : null}
          <button type="submit" disabled={busy} className="cursor-pointer rounded-lg border-0 bg-brand py-2.5 font-[inherit] text-body-sm font-semibold text-brand-ink hover:bg-brand-deep disabled:opacity-60">
            {busy ? 'Sending…' : 'Send'}
          </button>
          <p className="m-0 text-label-sm text-ink-faint">
            Your details go to {to} only. See our <a href="/privacy-policy#agencies" className="underline">privacy policy</a>.
          </p>
        </form>
      </dialog>
    </>
  );
}
