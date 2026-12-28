'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import { putSignedUpload } from '@/lib/upload-file';
import {
  addHrDocumentAction,
  prepareHrUploadAction,
  removeHrDocumentAction,
  revealHrAction,
  saveHrAction,
  setHrAccessAction,
} from './hr-actions';

/** ADR 0145: one encrypted field, masked until Reveal (which the server audits). Hidden again on leaving the page. */
export function RevealField({
  userId,
  field,
  label,
  masked,
  isSet,
}: {
  userId: string;
  field: string;
  label: string;
  masked: string;
  isSet: boolean;
}) {
  const { toast } = useToast();
  const [shown, setShown] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <dt className={s.label}>{label}</dt>
      <dd
        style={{
          margin: '2px 0 0',
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontFamily: 'var(--f-mono)', fontSize: 12 }}>
          {isSet ? (shown ?? masked) : 'Not set'}
        </span>
        {isSet ? (
          <button
            type="button"
            className={s.btn}
            style={{ padding: '2px 8px' }}
            disabled={pending}
            onClick={() =>
              shown !== null
                ? setShown(null)
                : start(async () => {
                    const r = await revealHrAction(userId, field);
                    if (!r.ok)
                      toast({ variant: 'error', title: 'Not shown', description: r.error });
                    else setShown(r.value ?? '');
                  })
            }
          >
            {shown !== null ? 'Hide' : pending ? 'Opening…' : 'Reveal'}
          </button>
        ) : null}
      </dd>
    </div>
  );
}

type HrValues = {
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  homeAddress: string;
  bankBsb: string;
  bankAccount: string;
  superFund: string;
  payType: string;
  leaveAnnualDays: string;
  leavePersonalDays: string;
};
const LABEL: Record<keyof HrValues, string> = {
  emergencyName: 'Emergency contact name',
  emergencyRelation: 'Relationship',
  emergencyPhone: 'Emergency phone',
  homeAddress: 'Home address',
  bankBsb: 'BSB',
  bankAccount: 'Account number',
  superFund: 'Superannuation fund',
  payType: 'Pay type (e.g. PAYG)',
  leaveAnnualDays: 'Annual leave (days)',
  leavePersonalDays: 'Personal leave (days)',
};
const SECRET = new Set<keyof HrValues>(['emergencyPhone', 'homeAddress', 'bankBsb', 'bankAccount']);

/** Edit the vault. Secret fields start empty (never sent to the browser): leave one empty to keep it, type to replace it. */
export function HrEditForm({
  userId,
  initial,
  keyConfigured,
}: {
  userId: string;
  initial: Omit<HrValues, 'emergencyPhone' | 'homeAddress' | 'bankBsb' | 'bankAccount'>;
  keyConfigured: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const blank: HrValues = {
    ...initial,
    emergencyPhone: '',
    homeAddress: '',
    bankBsb: '',
    bankAccount: '',
  };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<HrValues>(blank);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" className={s.btn} onClick={() => setOpen(true)}>
        <span className={s.glyph} aria-hidden>
          lock_open
        </span>
        Edit HR details
      </button>
    );
  return (
    <form
      className={s.card}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      onSubmit={(e) => {
        e.preventDefault();
        const patch: Record<string, unknown> = {};
        for (const k of Object.keys(LABEL) as (keyof HrValues)[]) {
          const v = f[k].trim();
          if (SECRET.has(k)) {
            if (v) patch[k] = v;
          } else if (v !== (initial as Record<string, string>)[k])
            patch[k] = k.startsWith('leave') ? (v === '' ? null : v) : v;
        }
        if (!Object.keys(patch).length) return setOpen(false);
        setError(null);
        start(async () => {
          const r = await saveHrAction(userId, patch);
          if (!r.ok) return setError(r.error);
          toast({ variant: 'success', title: 'HR details saved' });
          setF(blank);
          setOpen(false);
          router.refresh();
        });
      }}
    >
      {!keyConfigured ? (
        <div className={s.warn} role="status">
          This server has no encryption key, so bank details, address and the emergency phone cannot
          be saved here.
        </div>
      ) : null}
      <div className={s.grid2}>
        {(Object.keys(LABEL) as (keyof HrValues)[]).map((k) => (
          <label key={k} className={`${s.field} ${k === 'homeAddress' ? s.full : ''}`}>
            <span className={s.label}>{LABEL[k]}</span>
            <input
              className={s.input}
              value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
              placeholder={SECRET.has(k) ? 'Leave empty to keep what is stored' : undefined}
              autoComplete="off"
              inputMode={
                k === 'bankBsb' || k === 'bankAccount' || k.startsWith('leave')
                  ? 'numeric'
                  : undefined
              }
              disabled={SECRET.has(k) && !keyConfigured}
            />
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
            setF(blank);
            setOpen(false);
          }}
          disabled={pending}
        >
          Cancel
        </button>
        <button type="submit" className={s.btnPrimary} disabled={pending}>
          {pending ? 'Saving…' : 'Save HR details'}
        </button>
      </div>
    </form>
  );
}

const CATEGORIES = [
  'Licensing',
  'Training & CPD',
  'Insurance',
  'HR & Contract',
  'Background',
  'Data Security',
  'Regulatory',
  'Other',
];

/** Add an HR file: details, and optionally the file (straight to the private bucket, then recorded). */
export function HrDocumentForm({ userId }: { userId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [d, setD] = useState({
    category: 'HR & Contract',
    title: '',
    reference: '',
    issuedOn: '',
    expiresOn: '',
    status: 'on_file',
  });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" className={s.btnPrimary} onClick={() => setOpen(true)}>
        <span className={s.glyph} aria-hidden>
          upload_file
        </span>
        Add document
      </button>
    );
  return (
    <form
      className={s.card}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          let key: string | null = null;
          if (file) {
            const signed = await prepareHrUploadAction(userId, {
              type: file.type,
              size: file.size,
            });
            if (!signed.ok) return setError(signed.error);
            try {
              await putSignedUpload(signed.value, file);
            } catch (err) {
              return setError(err instanceof Error ? err.message : 'The upload failed');
            }
            key = signed.value.key;
          }
          const r = await addHrDocumentAction(userId, d, key);
          if (!r.ok) return setError(r.error);
          toast({ variant: 'success', title: 'Document added to the vault' });
          setD({
            category: 'HR & Contract',
            title: '',
            reference: '',
            issuedOn: '',
            expiresOn: '',
            status: 'on_file',
          });
          setFile(null);
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <div className={s.grid2}>
        <label className={s.field}>
          <span className={s.label}>Category</span>
          <select
            className={s.input}
            value={d.category}
            onChange={(e) => setD({ ...d, category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span className={s.label}>Status</span>
          <select
            className={s.input}
            value={d.status}
            onChange={(e) => setD({ ...d, status: e.target.value })}
          >
            <option value="on_file">On file</option>
            <option value="verified">Verified</option>
            <option value="signed">Signed</option>
            <option value="expired">Expired</option>
          </select>
        </label>
        <label className={`${s.field} ${s.full}`}>
          <span className={s.label}>Document</span>
          <input
            className={s.input}
            value={d.title}
            onChange={(e) => setD({ ...d, title: e.target.value })}
            placeholder="National Police Check"
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>Reference / number</span>
          <input
            className={s.input}
            value={d.reference}
            onChange={(e) => setD({ ...d, reference: e.target.value })}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>Issued / signed</span>
          <input
            className={s.input}
            type="date"
            value={d.issuedOn}
            onChange={(e) => setD({ ...d, issuedOn: e.target.value })}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>Expiry / review</span>
          <input
            className={s.input}
            type="date"
            value={d.expiresOn}
            onChange={(e) => setD({ ...d, expiresOn: e.target.value })}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>File (PDF or image, up to 15 MB)</span>
          <input
            className={s.input}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>
      {error ? (
        <div className={s.alert} role="alert">
          {error}
        </div>
      ) : null}
      <div className={s.foot}>
        <button type="button" className={s.btn} onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={s.btnPrimary} disabled={pending}>
          {pending ? 'Saving…' : 'Add to vault'}
        </button>
      </div>
    </form>
  );
}

/** View (through /team/hr-file: checked, audited, a 60-second link) and Remove (asks first) for one HR file. */
export function HrDocumentActions({
  userId,
  documentId,
  hasFile,
  title,
}: {
  userId: string;
  documentId: string;
  hasFile: boolean;
  title: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      {hasFile ? (
        <a
          className={s.btn}
          href={`/team/hr-file/${userId}/${documentId}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          View file
        </a>
      ) : null}
      <button
        type="button"
        className={s.btnDanger}
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Remove “${title}” from the vault? Its file is deleted.`)) return;
          start(async () => {
            const r = await removeHrDocumentAction(userId, documentId);
            if (!r.ok) toast({ variant: 'error', title: 'Not removed', description: r.error });
            router.refresh();
          });
        }}
      >
        Remove
      </button>
    </span>
  );
}

/** The owner gives or takes back an admin's HR vault access. */
export function HrAccessToggle({ userId, on }: { userId: string; on: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  return (
    <label className={s.kind} style={{ display: 'inline-flex' }}>
      <input
        type="checkbox"
        checked={on}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          start(async () => {
            const r = await setHrAccessAction(userId, next);
            if (!r.ok) toast({ variant: 'error', title: 'Not changed', description: r.error });
            router.refresh();
          });
        }}
      />
      <span>May open the HR vault (owner&apos;s decision)</span>
    </label>
  );
}
