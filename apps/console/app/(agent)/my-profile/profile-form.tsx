'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { OwnProfile } from '@repo/core/team';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import { saveOwnProfileAction } from './actions';

type Form = {
  phone: string;
  licenceNumber: string;
  licenceClass: string;
  licenceExpiry: string;
  territory: string;
  territoryRadiusKm: string;
  languages: string;
  specialties: string;
  bio: string;
};

const list = (text: string) =>
  text
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

function formOf(p: OwnProfile): Form {
  return {
    phone: p.phone ?? '',
    licenceNumber: p.licenceNumber ?? '',
    licenceClass: p.licenceClass ?? 'Class 1',
    licenceExpiry: p.licenceExpiry ?? '',
    territory: p.territorySuburbs.join(', '),
    territoryRadiusKm: p.territoryRadiusKm === null ? '8' : String(p.territoryRadiusKm),
    languages: p.languages.join(', '),
    specialties: p.specialties.join(', '),
    bio: p.bio ?? '',
  };
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/**
 * Complete your profile (ADR 0140) in the Stitch workspace style: a head card, then one card per group. Sends only
 * what changed; core asks `profile:edit_own` and holds the field rules (the invite wizard's, unchanged). Commission,
 * role and kind are not here — the agency sets those.
 */
export function ProfileForm({ initial }: { initial: OwnProfile }) {
  const router = useRouter();
  const { toast } = useToast();
  const start0 = formOf(initial);
  const [form, setForm] = useState<Form>(start0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // What "complete" needs (ADR 0140): a mobile, a licence number and at least one suburb.
  const missing = [
    !form.phone.trim() && 'your mobile',
    !form.licenceNumber.trim() && 'your licence number',
    !list(form.territory).length && 'at least one suburb you cover',
  ].filter(Boolean) as string[];

  function patch(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const k of ['phone', 'licenceNumber', 'licenceClass'] as const) if (form[k].trim() !== start0[k].trim() && form[k].trim()) out[k] = form[k].trim();
    if (form.licenceExpiry !== start0.licenceExpiry) out.licenceExpiry = form.licenceExpiry || null;
    for (const [k, key] of [
      ['territory', 'territorySuburbs'],
      ['languages', 'languages'],
      ['specialties', 'specialties'],
    ] as const) {
      if (list(form[k]).join('|') !== list(start0[k]).join('|')) out[key] = list(form[k]);
    }
    if (form.territoryRadiusKm !== start0.territoryRadiusKm && form.territoryRadiusKm !== '') out.territoryRadiusKm = Number(form.territoryRadiusKm);
    if (form.bio.trim() !== start0.bio.trim()) out.bio = form.bio.trim() || null;
    return out;
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const p = patch();
    if (!Object.keys(p).length) {
      toast({ variant: 'info', title: 'Nothing changed', duration: 2500 });
      return;
    }
    setError(null);
    start(async () => {
      const r = await saveOwnProfileAction(p);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast({ variant: 'success', title: 'Profile saved' });
      router.refresh();
    });
  }

  const field = (id: keyof Form, label: string, input: React.ReactNode, hint?: string, full?: boolean) => (
    <div className={`${s.field} ${full ? s.full : ''}`}>
      <label className={s.label} htmlFor={`mp-${id}`}>
        {label}
      </label>
      {input}
      {hint ? <span className={s.hint}>{hint}</span> : null}
    </div>
  );
  const input = (id: keyof Form, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={`mp-${id}`} className={s.input} value={form[id]} onChange={set(id)} {...extra} />
  );

  return (
    <div className={`${s.root} ${s.page}`}>
      <div className={s.crumbs}>My desk / My profile</div>

      <section className={s.hero}>
        <span className={s.avatar} aria-hidden>
          {initialsOf(initial.name)}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <h1 className={s.h1}>{initial.name}</h1>
            <span className={initial.incomplete ? s.pillWarn : s.pillOk}>{initial.incomplete ? 'Profile incomplete' : 'Profile complete'}</span>
          </div>
          <p className={s.sub}>Your licence, territory and how buyers reach you. Commission and your role are set by your agency.</p>
        </div>
      </section>

      {missing.length ? (
        <div className={s.banner} role="status">
          <span>
            <strong>Complete your profile.</strong> Add {missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0]} so the agency can put you on listings and leads.
          </span>
        </div>
      ) : null}

      <form onSubmit={save} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Contact</h2>
          </div>
          <div className={s.grid2}>
            {field('phone', 'Work mobile', input('phone', { type: 'tel', autoComplete: 'tel', placeholder: '0418 920 441' }), 'Shown on your listings so buyers can call you.')}
          </div>
        </section>

        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Licensing &amp; accreditation</h2>
          </div>
          <div className={s.grid2}>
            {field('licenceNumber', 'Licence number', input('licenceNumber', { autoComplete: 'off' }))}
            {field('licenceClass', 'Licence class', input('licenceClass', { autoComplete: 'off' }))}
            {field('licenceExpiry', 'Licence expiry', input('licenceExpiry', { type: 'date' }))}
          </div>
        </section>

        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Territory &amp; specialties</h2>
          </div>
          <div className={s.grid2}>
            {field('territory', 'Suburbs you cover', input('territory', { placeholder: 'Richmond, Cremorne, South Yarra' }), 'Comma separated, 1 to 20.', true)}
            {field('territoryRadiusKm', 'Radius (km)', input('territoryRadiusKm', { type: 'number', min: 0.5, max: 50, step: 0.5, inputMode: 'decimal' }))}
            {field('languages', 'Languages', input('languages', { placeholder: 'English, Mandarin' }), 'Comma separated.')}
            {field('specialties', 'Specialties', input('specialties', { placeholder: 'Townhouses, Auctions' }), 'Comma separated.', true)}
          </div>
        </section>

        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Public bio</h2>
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="mp-bio">
              A few lines for buyers and sellers
            </label>
            <textarea id="mp-bio" className={`${s.input} ${s.textarea}`} value={form.bio} onChange={set('bio')} maxLength={4000} />
          </div>
        </section>

        {error ? (
          <div className={s.alert} role="alert">
            <span className={s.glyph} aria-hidden>
              error
            </span>
            {error}
          </div>
        ) : null}

        <div className={s.foot} style={{ borderTop: 0, paddingTop: 0 }}>
          <button type="button" className={s.btn} onClick={() => setForm(start0)} disabled={pending}>
            Reset
          </button>
          <button type="submit" className={s.btnPrimary} disabled={pending}>
            {pending ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
