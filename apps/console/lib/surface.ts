import { headers } from 'next/headers';
import { can, type Actor } from '@repo/core/permissions';

export type ConsoleSurface = 'agent' | 'agency' | 'admin';

/**
 * Which console this request is for.
 *
 * Middleware resolves it from the host and passes it down as a header —
 * non-negotiable #12: never hardcode a surface, and never read the hostname
 * again further in.
 */
export async function currentSurface(): Promise<ConsoleSurface> {
  const raw = (await headers()).get('x-console-surface');
  return raw === 'agent' || raw === 'admin' ? raw : 'agency';
}

/** The agency whose own host this is (ADR 0113), from middleware's header; null on agents.*, agency.*, admin.*. */
export async function hostAgencySlug(): Promise<string | null> {
  return (await headers()).get('x-console-agency-slug');
}

/**
 * Where the agent desk is, for a link or a redirect. On an agency's own host both consoles are this host, so a
 * path; elsewhere the agent host from env (the legacy split).
 */
export async function agentDeskUrl(path: string): Promise<string> {
  if (await hostAgencySlug()) return path;
  return `${(process.env.NEXT_PUBLIC_AGENT_URL ?? 'http://agents.lvh.me:3001').replace(/\/$/, '')}${path}`;
}

/** Where the agency console is (ADR 0150: an owner or admin sent off the agent desk); the mirror of agentDeskUrl. */
export async function agencyConsoleUrl(path: string): Promise<string> {
  if (await hostAgencySlug()) return path;
  return `${(process.env.NEXT_PUBLIC_AGENCY_URL ?? 'http://agency.lvh.me:3001').replace(/\/$/, '')}${path}`;
}

/**
 * The surface an API or action may act as: 'agency' only for someone can() lets into the agency console.
 * On an agency's own host the surface comes from the page's path (ADR 0113), which the caller chose, so the
 * permission decides, never the header alone.
 */
export function allowedSurface(actor: Actor, raw: string | null): 'agency' | 'agent' {
  return raw === 'agency' && !!actor.agencyId && can(actor, 'console:agency', { type: 'console', agencyId: actor.agencyId }) ? 'agency' : 'agent';
}

export type SurfaceCopy = {
  surface: ConsoleSurface;
  /** Where a signed-in member of this surface belongs. */
  home: string;
  productName: string;
  signInTitle: string;
  signInSubtitle: string;
  emailLabel: string;
  signUpTitle: string;
  signUpSubtitle: string;
  resetSubtitle: string;
  /**
   * Agencies self-register; agents cannot. An agent only ever arrives through
   * an invite link, so offering "Register an Agency" on the agent host sent
   * them off to create a second agency of their own.
   */
  selfRegisters: boolean;
  noAccountHint: string;
};

const AGENCY: SurfaceCopy = {
  surface: 'agency',
  home: '/overview',
  productName: 'Agency OS',
  signInTitle: 'Sign in to Agency OS',
  signInSubtitle: 'Enter your agency email and password to access your account.',
  emailLabel: 'Agency email',
  signUpTitle: 'Create your Agency OS account',
  signUpSubtitle: 'Use your agency email and a password to get started.',
  resetSubtitle: 'Recover access to your agency console by email.',
  selfRegisters: true,
  noAccountHint: 'Register an Agency',
};

const AGENT: SurfaceCopy = {
  surface: 'agent',
  home: '/assistant',
  productName: 'Agent Desk',
  signInTitle: 'Sign in to your agent desk',
  signInSubtitle: 'Enter the email your agency invited, and your password.',
  emailLabel: 'Your email',
  signUpTitle: 'Set up your agent account',
  signUpSubtitle: 'Open the invite link your agency sent you to finish setting up.',
  resetSubtitle: 'Recover access to your agent desk by email.',
  selfRegisters: false,
  noAccountHint: 'Agents join by invitation — ask your agency to send you a link.',
};

/** The platform admin console (ADR 0049). Nobody signs up here: admins are made by a script. */
const ADMIN: SurfaceCopy = {
  surface: 'admin',
  home: '/platform',
  productName: 'Platform Admin',
  signInTitle: 'Sign in to Platform Admin',
  signInSubtitle: 'For the platform team only. Every page you open here is recorded.',
  emailLabel: 'Admin email',
  signUpTitle: 'Platform Admin',
  signUpSubtitle: 'Admin accounts are not created here.',
  resetSubtitle: 'Recover access to the admin console by email.',
  selfRegisters: false,
  noAccountHint: 'Admin accounts are made by the platform team.',
};

/**
 * An agency's own host (ADR 0113): its members sign in, agents arrive by invite, and nobody registers an agency
 * here (middleware sends /get-started and a bare /signup to /login). The page adds the agency's name.
 */
const AGENCY_HOST: SurfaceCopy = {
  surface: 'agency',
  home: '/overview',
  productName: 'LocalAgentHub OS',
  signInTitle: 'Sign in',
  signInSubtitle: 'Enter your email and password.',
  emailLabel: 'Your email',
  signUpTitle: 'Join your agency',
  signUpSubtitle: AGENT.signUpSubtitle,
  resetSubtitle: 'Recover access to your agency’s console by email.',
  selfRegisters: false,
  noAccountHint: AGENT.noAccountHint,
};

export function copyFor(surface: ConsoleSurface): SurfaceCopy {
  if (surface === 'admin') return ADMIN;
  return surface === 'agent' ? AGENT : AGENCY;
}

export async function surfaceCopy(): Promise<SurfaceCopy> {
  if (await hostAgencySlug()) return AGENCY_HOST;
  return copyFor(await currentSurface());
}
