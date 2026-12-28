import type { RosterRow } from './roster';

/**
 * ADR 0144: the design's "AI insights" cards, written from the roster (SQL), never by a model: no spend, and no figure
 * a model made up (CLAUDE.md rule 4). Each line says what and who, and links where to act. Pure.
 */
export type Insight = { text: string; action: { label: string; href: string } | null };

const DAY = 86_400_000;

export function teamInsights(rows: RosterRow[], invites: { name: string }[], now: Date): Insight[] {
  const out: Insight[] = [];
  const active = rows.filter((r) => r.status === 'active');
  const quiet = active.filter(
    (r) => !r.lastSeenAt || now.getTime() - new Date(r.lastSeenAt).getTime() > 14 * DAY,
  );
  if (quiet.length) {
    const names = quiet
      .slice(0, 3)
      .map((r) => r.name)
      .join(', ');
    out.push({
      text: `${quiet.length === 1 ? `${names} has` : `${quiet.length} people have`} not opened the console in 14 days${quiet.length > 1 ? ` (${names}${quiet.length > 3 ? ', …' : ''})` : ''}.`,
      action: null,
    });
  }
  const lapsing = active.filter(
    (r) =>
      r.memberKind === 'agent' &&
      r.licenceExpiry &&
      new Date(r.licenceExpiry).getTime() - now.getTime() < 60 * DAY,
  );
  for (const r of lapsing.slice(0, 2)) {
    const expired = new Date(r.licenceExpiry!).getTime() < now.getTime();
    out.push({
      text: `${r.name}'s licence ${expired ? 'has expired' : 'expires within 60 days'}.`,
      action: { label: 'Open', href: `/team/agents/${r.userId}/details` },
    });
  }
  if (invites.length) {
    out.push({
      text:
        invites.length === 1
          ? `${invites[0]!.name}'s invitation is still pending.`
          : `${invites.length} invitations are still pending.`,
      action: { label: 'Resend', href: '/team#pending-invites' },
    });
  }
  return out;
}
