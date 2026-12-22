import { agencyProfile } from '@repo/core/agency';
import contactStyles from '@/components/contacts/contacts.module.css';
import { AddressForm } from '@/components/agency-profile/address-form';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** Settings → Agency profile (ADR 0129): what buyers see about the agency on its listings. */
export default async function Page() {
  const session = await requireConsoleAccess('agency');
  const p = await agencyProfile(getConsoleDb(), session.actor);
  return (
    <div className={contactStyles.wrap}>
      <div className={contactStyles.headText}>
        <h1 className={contactStyles.title}>Agency profile</h1>
        <p className={contactStyles.sub}>Shown on the agency card of every live listing. Without an address, buyers see “Address not added yet”.</p>
      </div>
      <section className={contactStyles.card} style={{ padding: '1rem' }}>
        {p.mayEdit ? (
          <AddressForm address={p.address} />
        ) : (
          <p style={{ margin: 0 }}>Office address: {p.address ?? 'not added yet'}. An owner or admin can change it.</p>
        )}
      </section>
    </div>
  );
}
