import { cache, Suspense, type ReactNode } from 'react';
import { adminShellCounts } from '@repo/core/platform';
import { hubFontVars } from '@/components/live-hub/fonts';
import { getConsoleDb } from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/require-platform-admin';
import { AdminFrame } from './admin-frame';
import styles from './os.module.css';

/**
 * The admin console's chrome (ADR 0049) in the client's Stitch "Admin OS" design (ADR 0146): no assistant, no Recents,
 * no agency ticker — the admin is a member of no agency. The frame paints at once; the header's counts and chip wait
 * for the admin gate (requirePlatformAdmin, cached per request) behind Suspense, so nothing is read for anyone else.
 */

const loadCounts = cache(async () => {
  const { admin } = await requirePlatformAdmin();
  return adminShellCounts(getConsoleDb(), admin);
});

const fmt = (v: number) => v.toLocaleString('en-AU');

async function Count({ of }: { of: 'agencies' | 'users' }) {
  const c = await loadCounts();
  return <>{fmt(of === 'agencies' ? c.agencies : c.siteUsers)}</>;
}

async function AgenciesChip() {
  const c = await loadCounts();
  return <span className={styles.chip}>{fmt(c.agencies)} Agencies · {fmt(c.agencyUsers)} Users</span>;
}

const chip = (text: string) => <span className={styles.chip}>{text}</span>;
const later = (node: ReactNode) => <Suspense fallback={null}>{node}</Suspense>;

export function AdminShell({ userLabel, children }: { userLabel: string; children: ReactNode }) {
  return (
    <div className={`${styles.frame} ${hubFontVars}`}>
      <AdminFrame
        userLabel={userLabel}
        counts={{ agencies: later(<Count of="agencies" />), users: later(<Count of="users" />) }}
        chips={{
          // Every admin page view is recorded (platform_view_log); the data is held in Sydney.
          platform: chip('AU Region · Access Logged'),
          agencies: later(<AgenciesChip />),
          users: chip('Audited Profile Access'),
          profile: chip('Access Logged · Platform Admin'),
          other: chip('AU Region · Access Logged'),
        }}
      >
        <div className={styles.content}>{children}</div>
      </AdminFrame>
    </div>
  );
}
