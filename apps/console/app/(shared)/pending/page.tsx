import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { awaitingApproval } from '@repo/core/platform/member-actor';
import { SignOutButton } from '@/components/sign-out-button';
import { AuthShell } from '../auth-shell';
import { getAuthAccount } from '../../../lib/auth-account';
import { getConsoleDb } from '../../../lib/db';

export const metadata: Metadata = {
  title: 'Waiting for verification',
};

/**
 * ADR 0148: where a member of an agency that waits for a platform admin lands. Nothing else in the console opens
 * until it is approved (the actor has no agency, so every can() refuses); approved, this page sends them on.
 */
export default async function PendingPage() {
  const account = await getAuthAccount();
  if (!account) redirect('/login?next=/pending');

  const waiting = await awaitingApproval(getConsoleDb(), account.userId);
  if (!waiting) redirect('/');

  const declined = waiting.rejectedReason !== null;
  return (
    <AuthShell
      title={declined ? 'Registration not approved' : 'Waiting for verification'}
      subtitle={`Signed in as ${account.email}.`}
      agencyName={waiting.agencyName}
      footer={<SignOutButton style={{ textDecoration: 'underline' }}>Sign out</SignOutButton>}
    >
      {declined ? (
        <div role="status" style={{ lineHeight: 1.6 }}>
          <p style={{ margin: '0 0 12px' }}>
            The platform team could not approve <strong>{waiting.agencyName}</strong>.
          </p>
          <p style={{ margin: '0 0 12px' }}>
            <strong>Reason:</strong> {waiting.rejectedReason}
          </p>
          <p style={{ margin: 0 }}>If you think this is a mistake, contact the platform team.</p>
        </div>
      ) : (
        <div role="status" style={{ lineHeight: 1.6 }}>
          <p style={{ margin: '0 0 12px' }}>
            Thanks for registering <strong>{waiting.agencyName}</strong>. The platform team is verifying your agency.
          </p>
          <p style={{ margin: 0 }}>
            We will email you as soon as it is approved, with your agency’s own address to sign in at. You do not need
            to do anything until then.
          </p>
        </div>
      )}
    </AuthShell>
  );
}
