import { type NextRequest, NextResponse } from 'next/server';
import { cookieDomainFor } from '@repo/auth/cookie-domain';
import { authCookiePrefix } from '@repo/auth/project';
import { authUnavailableResponse, sessionTooOld, stripSessionHeaders, updateSession } from '@repo/auth/middleware';
import { safeLocalPath } from '@repo/auth/safe-path';
import { agencySlugFromHost, surfaceForRequest } from '@repo/auth/agency-host';

export type ConsoleSurface = 'agent' | 'agency' | 'admin';

export function resolveSurface(
  host: string,
  override: string | undefined = process.env.CONSOLE_SURFACE_OVERRIDE,
): ConsoleSurface {
  // For deployments with no agents./agency. subdomains (e.g. two *.vercel.app
  // projects from this one app). Set per deployment; unset means host decides.
  if (override === 'agency' || override === 'agent' || override === 'admin') return override;
  const hostname = host.split(':')[0]?.toLowerCase() ?? '';
  if (hostname.startsWith('agency.') || hostname === 'agency.lvh.me') {
    return 'agency';
  }
  // The platform admin console (ADR 0049): the same app on its own host.
  if (hostname.startsWith('admin.')) return 'admin';
  return 'agent';
}

/**
 * The admin console's pages (ADR 0049). Route groups share one URL space, so
 * these paths exist on every host; middleware keeps each surface to its own.
 * The (admin) layout's requirePlatformAdmin is the gate — this only keeps the
 * hosts apart: the admin host serves nothing of an agency's console, and the
 * agency and agent hosts serve none of the admin's.
 */
const ADMIN_PATHS = ['/platform', '/agencies', '/agents', '/people', '/users', '/site-activity', '/emails', '/ai-cost', '/failed-work', '/access-log', '/review-moderation', '/site-ads'];

export function isAdminPath(pathname: string): boolean {
  return ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function withSurface(
  response: NextResponse,
  surface: ConsoleSurface,
) {
  response.headers.set('x-console-surface', surface);
  return response;
}

function homePath(surface: ConsoleSurface) {
  if (surface === 'admin') return '/platform';
  return surface === 'agency' ? '/overview' : '/assistant';
}

export async function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? 'agents.lvh.me';
  const { pathname } = request.nextUrl;
  // ADR 0113: an agency's own host ({slug}.<AGENCY_HOST_BASE>) serves both consoles, and the path says which (an
  // API call: the page it came from). Every other host decides as before. CONSOLE_SURFACE_OVERRIDE is a legacy
  // host's and never applies here.
  const agencySlug = agencySlugFromHost(host);
  const surface = agencySlug ? surfaceForRequest(pathname, request.headers.get('referer'), request.nextUrl.origin) : resolveSurface(host);
  // Host-aware, like the session cookies: COOKIE_DOMAIN=.lvh.me on a vercel.app
  // host was sent as-is, and the browser threw the cookie away.
  const cookieDomain = cookieDomainFor(host);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-console-surface', surface);

  /**
   * These three are middleware's to set and nobody else's.
   *
   * Everything downstream — requireConsoleSession, requireConsoleAccess and
   * now the listing actions — treats x-console-user-id as a statement that
   * this request's session was verified here. That is only true if a value
   * the caller sent under the same name cannot survive, so it is deleted
   * before anything else happens, on every path.
   *
   * updateSession deletes them too. This is not redundant, because there are
   * two ways to reach a Server Component without updateSession ever running:
   *
   *   - NEXT_PUBLIC_UI_PREVIEW=1 returns above without calling it at all, and
   *   - updateSession throws in publicEnv() BEFORE its own delete when a
   *     Supabase env var is missing, which the catch below swallows.
   *
   * In both cases the request used to be forwarded with the caller's own
   * headers intact. A typo in NEXT_PUBLIC_SUPABASE_URL should cost the
   * console its sessions, not hand out impersonation.
   */
  stripSessionHeaders(requestHeaders);
  // Also middleware's alone (ADR 0113): which agency's door this host is, and the path for a gate that sends a
  // member on to their own host. Never a permission input — the agency always comes from the membership.
  requestHeaders.delete('x-console-agency-slug');
  requestHeaders.delete('x-console-path');
  if (agencySlug) requestHeaders.set('x-console-agency-slug', agencySlug);
  requestHeaders.set('x-console-path', `${pathname}${request.nextUrl.search}`);

  const isAuthEntry =
    pathname.startsWith('/login') || pathname.startsWith('/signup');

  const isPublic =
    isAuthEntry ||
    pathname.startsWith('/reset') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/sign-out') ||
    // The OAuth return (ADR 0020). In dev it lands on localhost, which never
    // has the .lvh.me session; the route itself hands over to the right host
    // and refuses unless the signed-in user is the one who started it.
    pathname === '/api/integrations/oauth/return' ||
    // Uptime monitors (PLATFORM-PLAN 1.14): flags only, no data.
    pathname === '/api/health' ||
    // Meta's webhook (ADR 0115): no session; the route checks Meta's signature over the body.
    pathname === '/api/social/meta/webhook' ||
    // Meta's data-deletion callback (ADR 0117): no session; the route checks Meta's signed_request.
    pathname === '/api/social/meta/data-deletion';

  // Never in production: there it would skip sign-in on every page. The server also
  // refuses to start with it set (instrumentation-node.ts); this is the second line.
  const uiPreview = process.env.NEXT_PUBLIC_UI_PREVIEW === '1' && process.env.NODE_ENV !== 'production';

  // Escape hatch for UI mocks only — keep off for real sessions
  if (uiPreview) {
    let response = NextResponse.next({ request: { headers: requestHeaders } });
    response = withSurface(response, surface);

    if (pathname === '/') {
      const dest = request.nextUrl.clone();
      dest.pathname = homePath(surface);
      const redirect = NextResponse.redirect(dest);
      return withSurface(redirect, surface);
    }
    return response;
  }

  // One session check via updateSession (getClaims, ADR 0046) — never also call getMiddlewareUser
  let response: NextResponse;
  let userId: string | null = null;
  let authAt: number | undefined;

  try {
    const session = await updateSession(request, requestHeaders);
    // Auth unreachable: 503, never /login — the person is still signed in (PLATFORM-PLAN 1.1).
    if (session.unavailable && !isPublic) return withSurface(authUnavailableResponse(request), surface);
    userId = session.user?.id ?? null;
    authAt = session.user?.authAt;
    response = withSurface(session.response, surface);
  } catch {
    response = withSurface(
      NextResponse.next({ request: { headers: requestHeaders } }),
      surface,
    );
  }

  // PLATFORM-PLAN 1.22: the platform admin console signs in again after 12 hours (ADMIN_SESSION_MAX_HOURS), however
  // active the session: the cookies go and the person is sent to sign in, told why.
  if (surface === 'admin' && userId && authAt && !isPublic && sessionTooOld(authAt, Date.now(), process.env.ADMIN_SESSION_MAX_HOURS)) {
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.search = '?error=session_expired';
    const expired = NextResponse.redirect(login);
    for (const c of request.cookies.getAll()) {
      if (c.name.startsWith(authCookiePrefix())) expired.cookies.set(c.name, '', { maxAge: 0, path: '/', ...(cookieDomain ? { domain: cookieDomain } : {}) });
    }
    return withSurface(expired, surface);
  }

  // An invite link must reach the page even with a session already present.
  // Redirecting here dropped ?invite= along with the rest of the query, so an
  // agent who was signed in — or an owner testing the link — landed on the
  // dashboard and the invite was silently lost.
  const carriesInvite = request.nextUrl.searchParams.has('invite');

  // ?error= means a page just turned this session away and sent it here to be
  // told why. Bouncing it back to that page is an infinite redirect: the
  // layout refuses again, redirects here again, and the reason is never read.
  const carriesError = request.nextUrl.searchParams.has('error');

  // A page visit, not a Server Action. The sign-in and sign-up forms set the
  // session in the browser and then call syncAccountAction, which is a POST to
  // /login or /signup — already signed in. Redirecting that POST sent the action
  // to /overview: fetch followed the 307, the overview's tree was painted into
  // the form for a second or two, and the action's answer never came back.
  const isPageVisit = request.method === 'GET' || request.method === 'HEAD';

  // Signed-in users should not linger on login/signup
  if (userId && isAuthEntry && isPageVisit && !carriesInvite && !carriesError) {
    const next = request.nextUrl.searchParams.get('next');
    // A path on this host only (safeLocalPath), resolved against this origin so its own query survives.
    const dest = new URL(safeLocalPath(next, homePath(surface)), request.nextUrl.origin);
    const redirect = NextResponse.redirect(dest);
    // Whole cookies: name+value alone drops Domain/Max-Age — see packages/auth.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return withSurface(redirect, surface);
  }

  if (!isPublic && !userId) {
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.searchParams.set(
      'next',
      pathname === '/' ? homePath(surface) : pathname,
    );
    const redirect = NextResponse.redirect(login);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return withSurface(redirect, surface);
  }

  // Each host keeps to its own pages (ADR 0049). On the admin host: no sign-up
  // (admins are made by a script), and nothing of an agency's console —
  // /get-started included, where the login form sends an account with no
  // agency, which is exactly what a platform admin is.
  const adminSignup = surface === 'admin' && pathname.startsWith('/signup');
  // The sign-in security page (PLATFORM-PLAN 1.3, 1.22) is every surface's: platform admins need MFA too.
  const everySurface = pathname === '/security';
  // An agency's own host registers nobody (ADR 0113): a new agency starts on agency.<root>, an agent from an invite.
  const slugHostSignup =
    agencySlug !== null && (pathname.startsWith('/get-started') || (pathname.startsWith('/signup') && !carriesInvite));
  const offSurface =
    slugHostSignup ||
    (surface === 'admin' ? adminSignup || (!isPublic && !isAdminPath(pathname) && !everySurface) : isAdminPath(pathname));
  if (pathname === '/' || offSurface) {
    const dest = request.nextUrl.clone();
    dest.pathname = adminSignup || slugHostSignup ? '/login' : homePath(surface);
    if (offSurface) dest.search = '';
    const redirect = NextResponse.redirect(dest);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return withSurface(redirect, surface);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
