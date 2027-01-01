import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { readSignedIdentity, sessionHeaderSecret } from '@repo/auth/session-header';
import { safeLocalPath } from '@repo/auth/safe-path';
import { can, type Actor, type MembershipRole } from '@repo/core/permissions';
import { AWAITING_APPROVAL } from '@repo/core/platform/access';
import { agencyConsoleUrl, agentDeskUrl } from './surface';
import { loadActorContext, loadHeaderCounts, NO_COUNTS, type ActorContext, type HeaderCounts } from './load-actor';

const ROLE_LABELS: Record<MembershipRole, string> = {
  owner: 'Licensee in Charge',
  admin: 'Agency Admin',
  agent: 'Agent',
  assistant: 'Assistant',
  property_manager: 'Property Manager',
  read_only: 'Read only',
};

export type ConsoleSession = {
  userId: string;
  userLabel: string;
  userRole: string;
  /** The signed-in account's agency, for chrome. Null only before onboarding. */
  agencyName: string | null;
  actor: Actor;
};

/**
 * AuthN from middleware's verified session + AuthZ via can()/loadActor for the host surface.
 * Cached per request so nested layouts/pages reuse one answer.
 */
/**
 * The session, as middleware verified it.
 *
 * Middleware already verifies the session on every request (getClaims, ADR 0046)
 * and forwards the result as headers it clears first, so calling getUser() here was a
 * round trip to the auth service for an answer we already had — measured at
 * ~520 ms on every single page load, before any of the page's own work.
 *
 * Absent header means either middleware found nobody or the request did not
 * pass through it. Both are treated as "not signed in", so this fails closed.
 */
async function sessionFromMiddleware() {
  const h = await headers();
  // Believed only when middleware's signature verifies (PLATFORM-PLAN 1.2).
  const who = await readSignedIdentity((n) => h.get(n), 'x-console-user', Date.now(), sessionHeaderSecret());
  return who ? { userId: who.id, email: who.email, label: who.label || null } : null;
}

/** The chrome's own data. Never a permission input — those stay in can(). */
export type ConsoleChrome = {
  userRole: string;
  agencyName: string | null;
  /** PLATFORM-PLAN 3.7: shown as a banner on every page; can() already decided `mayResume`. */
  sendsPaused: ActorContext['sendsPaused'];
  /**
   * `newOffers` is already zeroed for anyone who may not read a private offer, and `unreadMail` narrowed — the
   * decisions are made by can() in load-actor.ts, never re-made by the chrome.
   */
  summary: HeaderCounts;
};

const CHROME_FALLBACK: ConsoleChrome = {
  userRole: 'Member',
  agencyName: null,
  sendsPaused: null,
  summary: NO_COUNTS,
};

/**
 * Who the request is, from middleware's headers alone.
 *
 * No database, no auth service — just the headers middleware already set after
 * verifying the session, so this returns in microseconds. The layout uses it to
 * paint the shell immediately; authorisation is a separate, slower question
 * answered by requireConsoleAccess below, under its own Suspense boundary.
 *
 * Signed out still fails closed: no header means no session, and we redirect.
 */
export async function requireConsoleSession(): Promise<{ userId: string; label: string }> {
  const session = await sessionFromMiddleware();
  if (!session) {
    redirect('/login');
  }
  return {
    userId: session.userId,
    label: session.label || session.email?.split('@')[0] || 'User',
  };
}

/**
 * Agency name, role and header counts — everything the chrome shows and
 * nothing it decides with.
 *
 * Resolves a round trip after the shell has already painted, so it must never
 * reject: a throw here would blank the chrome over a decorative count.
 */
export async function loadConsoleChrome(userId: string): Promise<ConsoleChrome> {
  try {
    const context = await loadActorContext(userId);
    if (!context) return CHROME_FALLBACK;
    const role = context.actor.membershipRole;
    return {
      userRole: role ? ROLE_LABELS[role] : 'Member',
      agencyName: context.agencyName,
      sendsPaused: context.sendsPaused,
      // Its own statement, after the actor: the gate and the page never wait for it (V1-PERFORMANCE-PLAN step 4).
      summary: await loadHeaderCounts(userId),
    };
  } catch {
    return CHROME_FALLBACK;
  }
}

export const requireConsoleAccess = cache(
  async (surface: 'agency' | 'agent'): Promise<ConsoleSession> => {
    const session = await sessionFromMiddleware();
    if (!session) {
      redirect('/login');
    }

    const context = await loadActorContext(session.userId);
    const actor = context?.actor ?? null;

    if (actor === null) {
      redirect('/login?error=database');
    }

    // ADR 0113: a member is sent to their own agency's host — from another agency's host (wrong_agency) or from
    // agents.* / agency.* (D3) — once that host is up. Same path and query; the shared cookie keeps them signed in.
    if (context?.ownAgencyOrigin) {
      const h = await headers();
      redirect(`${context.ownAgencyOrigin}${safeLocalPath(h.get('x-console-path'), surface === 'agency' ? '/overview' : '/assistant')}`);
    }

    // ADR 0148: the agency waits for a platform admin — the waiting page, not the sign-in page.
    if (context?.blocked && AWAITING_APPROVAL.has(context.blocked)) {
      redirect('/pending');
    }

    // Shut out by the platform (ADR 0050): say so, never offer to register another agency.
    if (context?.blocked) {
      redirect(`/login?error=${context.blocked}`);
    }

    // Signed in but not in any agency yet — send them to register one (ADR 0006),
    // rather than bouncing to a login page they are already past.
    if (!actor.agencyId || !actor.membershipRole) {
      redirect('/get-started');
    }

    const action = surface === 'agency' ? 'console:agency' : 'console:agent';
    if (!can(actor, action, { type: 'console', agencyId: actor.agencyId })) {
      if (surface === 'agency') redirect(await agentDeskUrl('/listings'));
      // ADR 0150: an owner or admin has no agent desk; their console is the agency's.
      if (can(actor, 'console:agency', { type: 'console', agencyId: actor.agencyId })) redirect(await agencyConsoleUrl('/overview'));
      redirect('/login?error=forbidden');
    }

    const userLabel =
      session.label || context?.userName || session.email?.split('@')[0] || 'User';
    const userRole = actor.membershipRole
      ? ROLE_LABELS[actor.membershipRole]
      : 'Member';

    return {
      userId: session.userId,
      userLabel,
      userRole,
      agencyName: context?.agencyName ?? null,
      actor,
    };
  },
);
