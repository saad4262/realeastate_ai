'use client';

import { useState, useTransition } from 'react';
import contactStyles from '@/components/contacts/contacts.module.css';
import { saveAgencyAddressAction } from '@/lib/agency-profile-actions';

/** The agency's address, shown on the agency card of every live listing. Owner/admin only (the server checks). */
export function AddressForm({ address }: { address: string | null }) {
  const [value, setValue] = useState(address ?? '');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setNote(null);
        start(async () => {
          const r = await saveAgencyAddressAction(value);
          setNote(r.ok ? { ok: true, text: r.address ? 'Saved. Your listings show it within a minute.' : 'Cleared. Listings now say “Address not added yet”.' } : { ok: false, text: r.error });
        });
      }}
      style={{ display: 'grid', gap: '0.5rem' }}
    >
      <label htmlFor="agencyAddress" style={{ fontWeight: 600 }}>Office address</label>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <input
          id="agencyAddress"
          className={contactStyles.input}
          value={value}
          maxLength={200}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Suite 1, Level 2, 27 Ringwood Street, Ringwood VIC 3134"
        />
        <button type="submit" className={contactStyles.btn} disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
      {note ? <p role={note.ok ? 'status' : 'alert'} style={{ margin: 0, color: note.ok ? 'var(--text-secondary)' : 'var(--danger, #b91c1c)' }}>{note.text}</p> : null}
    </form>
  );
}
