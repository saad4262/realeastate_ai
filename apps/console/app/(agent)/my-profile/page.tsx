import { redirect } from 'next/navigation';
import { loadOwnProfile } from '@repo/core/team';
import { getConsoleDb } from '../../../lib/db';
import { requireConsoleAccess } from '../../../lib/require-console-access';
import { ProfileForm } from './profile-form';

export const dynamic = 'force-dynamic';

/**
 * Complete your profile (ADR 0141): after a quick invite the agent gives their own mobile, licence and territory —
 * the client's Stitch "Personal & Professional Details" tab, as a form. Staff (no agent profile) go to their desk.
 */
export default async function MyProfilePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const [{ actor }, { from }] = await Promise.all([requireConsoleAccess('agent'), searchParams]);
  const profile = await loadOwnProfile(getConsoleDb(), actor);
  if (!profile) redirect('/my-live-hub');
  // Straight from the invite link with nothing left to fill in (an old-form invite): the desk, not a form.
  if (from === 'join' && !profile.incomplete) redirect('/listings');
  return <ProfileForm initial={profile} />;
}
