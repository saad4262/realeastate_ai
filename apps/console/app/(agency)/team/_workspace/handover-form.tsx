'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import { handoverWorkAction } from './actions';

/** ADR 0144: choose who receives the work and which kinds; asks once before moving it. */
export function HandoverForm({
  userId,
  name,
  receivers,
  counts,
}: {
  userId: string;
  name: string;
  receivers: { userId: string; name: string }[];
  counts: { contacts: number; leads: number; listings: number };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [to, setTo] = useState('');
  const [pick, setPick] = useState({
    contacts: counts.contacts > 0,
    leads: counts.leads > 0,
    listings: counts.listings > 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className={s.card}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        const who = receivers.find((r) => r.userId === to)?.name ?? 'them';
        if (!window.confirm(`Give ${name}'s selected work to ${who}? ${name} stays in the agency.`))
          return;
        setError(null);
        start(async () => {
          const r = await handoverWorkAction(userId, { to, ...pick });
          if (!r.ok) return setError(r.error);
          setDone(r.summary);
          toast({ variant: 'success', title: 'Work handed over', description: r.summary });
          router.refresh();
        });
      }}
    >
      <label className={s.field}>
        <span className={s.label}>Give the work to</span>
        <select className={s.input} value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Choose an agent</option>
          {receivers.map((r) => (
            <option key={r.userId} value={r.userId}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset
        style={{ border: 0, margin: 0, padding: 0, display: 'flex', gap: 8, flexWrap: 'wrap' }}
      >
        <legend className={s.label}>What moves</legend>
        {(['contacts', 'leads', 'listings'] as const).map((k) => (
          <label key={k} className={s.kind}>
            <input
              type="checkbox"
              checked={pick[k]}
              onChange={(e) => setPick({ ...pick, [k]: e.target.checked })}
            />
            <span>
              {k === 'contacts'
                ? 'Assigned contacts'
                : k === 'leads'
                  ? 'Open leads'
                  : 'Their place on live listings'}{' '}
              ({counts[k]})
            </span>
          </label>
        ))}
      </fieldset>
      {error ? (
        <div className={s.alert} role="alert">
          {error}
        </div>
      ) : null}
      {done ? (
        <div className={s.ok} role="status">
          Moved: {done}
        </div>
      ) : null}
      <div className={s.foot}>
        <button
          type="submit"
          className={s.btnPrimary}
          disabled={pending || !to || !(pick.contacts || pick.leads || pick.listings)}
        >
          {pending ? 'Moving…' : 'Hand over'}
        </button>
      </div>
    </form>
  );
}
