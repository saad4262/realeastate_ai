'use client';

import { useState, useTransition } from 'react';
import { setAdAudienceConsentAction } from '@/lib/adtech-actions';

/**
 * ADR 0116: record or withdraw a contact's consent to be matched, hashed, with the agency's ad accounts. Recording
 * asks how they agreed (kept with the date and who recorded it). Withdrawing stops anything more being sent.
 */
export function AdConsentControl({ contactId, consented, mayEdit }: { contactId: string; consented: boolean; mayEdit: boolean }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  if (!mayEdit) return null;
  const run = (on: boolean) =>
    start(async () => {
      const r = await setAdAudienceConsentAction(contactId, on, on ? note : 'Withdrawn on the profile');
      if (!r.ok) setError(r.error);
      else {
        setError(null);
        setOpen(false);
        setNote('');
      }
    });
  if (consented) {
    return (
      <button type="button" onClick={() => run(false)} disabled={pending} style={{ marginLeft: '0.5rem' }}>
        Withdraw
      </button>
    );
  }
  return (
    <span style={{ display: 'inline-flex', gap: '0.25rem', marginLeft: '0.5rem', flexWrap: 'wrap' }}>
      {open ? (
        <>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="How they agreed (e.g. ticked the box on the appraisal form)" aria-label="How they agreed" />
          <button type="button" onClick={() => run(true)} disabled={pending || !note.trim()}>Record</button>
        </>
      ) : (
        <button type="button" onClick={() => setOpen(true)}>Record consent</button>
      )}
      {error ? <span role="alert">{error}</span> : null}
    </span>
  );
}
