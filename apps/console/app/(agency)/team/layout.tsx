import { redirect } from 'next/navigation';
import { can, refusedForMfa } from '@repo/core/permissions';
import { rosterStats } from '@repo/core/team-workspace';
import { hubFontVars } from '@/components/live-hub/fonts';
import { requireConsoleAccess } from '../../../lib/require-console-access';
import { getTeamRoster } from '../../../lib/team-roster';
import { TeamTabs } from './team-tabs';

/** Agency & Team Management (ADR 0144) — owner|admin via can(team:manage). */
export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  const { actor } = await requireConsoleAccess('agency');
  // PLATFORM-PLAN 1.3: refused only for want of a recent second factor → verify it, then come back here.
  if (refusedForMfa(actor, 'team:manage', { type: 'team', agencyId: actor.agencyId }))
    redirect('/security?next=/team');
  if (
    !can(actor, 'team:manage', {
      type: 'team',
      agencyId: actor.agencyId,
    })
  ) {
    redirect('/overview');
  }
  // ADR 0144: the Stitch workspace's tab bar over every team page. Its counts come from the same per-request roster
  // the page reads (lib/team-roster), so this adds no query.
  const { roster, org } = await getTeamRoster();
  const s = rosterStats(roster, []);
  // The Stitch type (Alata, Instrument Sans), as LIVE HUB and CRM load it (ADR 0141). Full bleed like them: the tab
  // bar runs edge to edge under the header and `.page` owns the design's 24px margin, not the shell's padding.
  return (
    <div data-full-bleed className={hubFontVars}>
      <TeamTabs
        counts={{
          agents: s.agents,
          staff: s.staff,
          online: s.online,
          users: s.totalUsers,
          offices: org.offices.length,
        }}
      />
      {children}
    </div>
  );
}
