import { Suspense } from 'react';
import { HubHomePage } from '@/components/live-hub/pages';
import { ProfileBanner } from '@/components/team/profile-banner';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const { actor } = await requireConsoleAccess('agent');
  return (
    <>
      {/* ADR 0140: its own boundary, so the hub never waits on it. */}
      <Suspense fallback={null}>
        <ProfileBanner actor={actor} />
      </Suspense>
      <HubHomePage surface="agent" />
    </>
  );
}
