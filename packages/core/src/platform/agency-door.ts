import { agencyHostBase, agencyOrigin, type AgencyHostBase } from '@repo/auth/agency-host';
import type { AccessBlock } from './access';
import type { MemberContext } from './member-actor';

/**
 * Whether a signed-in person is at their own agency's door (ADR 0113). Pure: the console's actor loader calls it
 * with memberContext's one statement and the host's slug (middleware's header), and acts on the answer.
 *
 * - `shut`: the actor loses its agency for this request, so every can() refuses — pages, APIs and actions alike.
 *   `blocked` says why for the sign-in page. A platform block (ADR 0050) is told before "wrong agency".
 * - `ownAgencyOrigin`: where to send this member — their agency's host, once it is up (`host_ready_at`) and the
 *   feature is on. Null when they are already there, or there is nowhere to send them.
 *
 * The host only ever shuts a door. Which agency the actor acts for always comes from the membership.
 */
export type AgencyDoor =
  | { open: true; ownAgencyOrigin: string | null }
  | { open: false; blocked: AccessBlock | null; ownAgencyOrigin: string | null };

export function agencyDoor(
  m: Pick<MemberContext, 'actor' | 'blocked' | 'agencySlug' | 'agencyHostReady'>,
  hostSlug: string | null,
  base: AgencyHostBase | null = agencyHostBase(),
): AgencyDoor {
  // Suspended agency, blocked member, or no active membership (ADR 0050): shut as before. On an agency's own host,
  // no agency at all is "not this door", never "register one here".
  if (!m.actor.agencyId) return { open: false, blocked: m.blocked ?? (hostSlug ? 'wrong_agency' : null), ownAgencyOrigin: null };
  const own = m.agencyHostReady ? agencyOrigin(m.agencySlug, base) : null;
  if (hostSlug && m.agencySlug !== hostSlug) return { open: false, blocked: 'wrong_agency', ownAgencyOrigin: own };
  return { open: true, ownAgencyOrigin: hostSlug ? null : own };
}
