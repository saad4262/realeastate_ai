'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import { editMemberJobAction } from './actions';

export type JobValues = {
  positionTitle: string;
  department: string;
  employmentType: string;
  reportsTo: string;
  officeExtension: string;
  workingHours: string;
  preferredChannel: string;
  mandate: string;
  approvalAuthority: string;
  reivMembership: string;
  cpdPoints: string;
  cpdRequired: string;
  cpdYear: string;
};

type Key = keyof JobValues;
const LABELS: Record<Key, string> = {
  positionTitle: 'Position title',
  department: 'Department',
  employmentType: 'Employment type',
  reportsTo: 'Reports to',
  officeExtension: 'Office extension',
  workingHours: 'Working hours',
  preferredChannel: 'Preferred channel',
  mandate: 'Core mandate',
  approvalAuthority: 'Approval authority (one per line)',
  reivMembership: 'REIV / institute membership',
  cpdPoints: 'CPD points done',
  cpdRequired: 'CPD points required',
  cpdYear: 'CPD year',
};
const PLACEHOLDER: Partial<Record<Key, string>> = {
  positionTitle: 'Senior Sales Agent',
  department: 'Sales',
  employmentType: 'Full-time · Salaried + Commission',
  officeExtension: 'Ext. 204',
  workingHours: 'Mon–Fri · 8:30 am – 5:00 pm',
  preferredChannel: 'WhatsApp & direct call',
  reivMembership: 'REIV-44891 · Accredited Auctioneer',
};

/**
 * ADR 0144: the job facts the workspace shows, edited in place. Sends only what changed; core checks every rule
 * (who may, reports-to in the agency, CPD only for agents) and its sentence is shown as it comes.
 */
export function JobForm({
  userId,
  initial,
  agent,
  people,
}: {
  userId: string;
  initial: JobValues;
  agent: boolean;
  people: { userId: string; name: string }[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<JobValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set =
    (k: Key) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  const keys: Key[] = [
    'positionTitle',
    'department',
    'employmentType',
    'reportsTo',
    'officeExtension',
    'workingHours',
    'preferredChannel',
    'mandate',
    'approvalAuthority',
    ...(agent ? (['reivMembership', 'cpdPoints', 'cpdRequired', 'cpdYear'] as Key[]) : []),
  ];

  function save(e: React.FormEvent) {
    e.preventDefault();
    const patch: Record<string, unknown> = {};
    for (const k of keys) {
      if (form[k].trim() === initial[k].trim()) continue;
      const v = form[k].trim();
      if (k === 'approvalAuthority')
        patch[k] = v
          ? v
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean)
          : null;
      else if (k === 'reportsTo') patch[k] = v || null;
      else if (k === 'cpdPoints' || k === 'cpdRequired' || k === 'cpdYear')
        patch[k] = v === '' ? null : v;
      else patch[k] = v || null;
    }
    if (!Object.keys(patch).length) {
      setOpen(false);
      return;
    }
    setError(null);
    start(async () => {
      const r = await editMemberJobAction(userId, patch);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast({ variant: 'success', title: 'Details saved' });
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <button type="button" className={s.btn} onClick={() => setOpen(true)}>
        <span className={s.glyph} aria-hidden>
          edit
        </span>
        Edit job details
      </button>
    );
  }

  return (
    <form
      onSubmit={save}
      className={s.card}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <h3 className={s.cardTitle}>Job details</h3>
      <div className={s.grid2}>
        {keys.map((k) => (
          <label
            key={k}
            className={`${s.field} ${k === 'mandate' || k === 'approvalAuthority' ? s.full : ''}`}
          >
            <span className={s.label}>{LABELS[k]}</span>
            {k === 'reportsTo' ? (
              <select className={s.input} value={form.reportsTo} onChange={set('reportsTo')}>
                <option value="">Nobody</option>
                {people
                  .filter((p) => p.userId !== userId)
                  .map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.name}
                    </option>
                  ))}
              </select>
            ) : k === 'mandate' || k === 'approvalAuthority' ? (
              <textarea
                className={`${s.input} ${s.textarea}`}
                value={form[k]}
                onChange={set(k)}
                maxLength={k === 'mandate' ? 2000 : 2400}
              />
            ) : (
              <input
                className={s.input}
                value={form[k]}
                onChange={set(k)}
                placeholder={PLACEHOLDER[k]}
                inputMode={k.startsWith('cpd') ? 'numeric' : undefined}
              />
            )}
          </label>
        ))}
      </div>
      {error ? (
        <div className={s.alert} role="alert">
          {error}
        </div>
      ) : null}
      <div className={s.foot}>
        <button
          type="button"
          className={s.btn}
          onClick={() => {
            setForm(initial);
            setError(null);
            setOpen(false);
          }}
          disabled={pending}
        >
          Cancel
        </button>
        <button type="submit" className={s.btnPrimary} disabled={pending}>
          {pending ? 'Saving…' : 'Save details'}
        </button>
      </div>
    </form>
  );
}
