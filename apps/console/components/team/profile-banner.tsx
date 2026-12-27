import Link from 'next/link';
import { loadOwnProfile } from '@repo/core/team';
import type { Actor } from '@repo/core/permissions';
import { getConsoleDb } from '@/lib/db';
import s from './stitch-forms.module.css';

/** ADR 0140: on the agent's home, until they have given their mobile, licence and territory. One read; nothing for staff. */
export async function ProfileBanner({ actor }: { actor: Actor }) {
  const profile = await loadOwnProfile(getConsoleDb(), actor).catch(() => null);
  if (!profile?.incomplete) return null;
  return (
    <div className={s.root} style={{ padding: '16px 24px 0' }}>
      <div className={s.banner} role="status">
        <span>
          <strong>Complete your profile.</strong> Add your mobile, licence and territory so the agency can put you on listings and leads.
        </span>
        <Link href="/my-profile" className={s.btnPrimary}>
          Complete profile
        </Link>
      </div>
    </div>
  );
}
