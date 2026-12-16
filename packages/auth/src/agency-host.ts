/**
 * An agency's own console host (ADR 0113): `{slug}.<AGENCY_HOST_BASE's host>`, e.g. `abdul.findoraaus.com.au`.
 *
 * The host is a door, never a key. Which agency's data a request touches always comes from the person's
 * membership (load-actor → memberContext), never from the slug in the host: the slug only decides whether this
 * signed-in person is at THEIR agency's door. Pure and edge-safe — middleware imports it.
 */

/** A DNS label: 1–63 of a-z, 0-9 and '-', not starting or ending with '-'. */
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Never an agency's host. The console's own hosts first: an agency named "Admin" must never own admin.<root>.
 * Then names that would pass for the platform's own pages (a phishing door with our certificate on it).
 */
export const RESERVED_AGENCY_SLUGS: ReadonlySet<string> = new Set([
  'www', 'agents', 'agent', 'agency', 'agencies', 'admin', 'administrator', 'api', 'app', 'apps', 'auth', 'login',
  'signin', 'signup', 'register', 'account', 'accounts', 'my', 'mail', 'email', 'smtp', 'imap', 'pop', 'ftp', 'mx',
  'ns', 'ns1', 'ns2', 'dns', 'status', 'help', 'support', 'docs', 'blog', 'news', 'cdn', 'static', 'assets', 'media',
  'img', 'images', 'files', 'dev', 'staging', 'stage', 'test', 'testing', 'preview', 'beta', 'demo', 'sandbox',
  'console', 'dashboard', 'platform', 'billing', 'pay', 'payments', 'invoice', 'secure', 'security', 'sso', 'oauth',
  'webhook', 'webhooks', 'hooks', 'cron', 'jobs', 'health', 'internal', 'system', 'root', 'localhost', 'portal',
  'site', 'web', 'home', 'search', 'chat', 'guide', 'findora', 'findoraaus', 'localagenthub', 'archived-listings',
]);

/** Whether `slug` can be an agency's host label. Punycode (`xn--`) and any `--` are refused: slugifyAgency never makes them. */
export function isAllowedAgencySlug(slug: string): boolean {
  return DNS_LABEL.test(slug) && !slug.includes('--') && !RESERVED_AGENCY_SLUGS.has(slug);
}

export type AgencyHostBase = { protocol: 'https:' | 'http:'; hostname: string; port: string };

/**
 * `AGENCY_HOST_BASE` (e.g. `https://findoraaus.com.au`, `http://lvh.me:3001` locally). Unset or unreadable: the
 * feature is off — no host is an agency's, nobody is redirected, and the console behaves exactly as before.
 * It must sit under COOKIE_DOMAIN, or a session from agency.<root> would not reach {slug}.<root> (ADR 0003).
 */
export function agencyHostBase(raw: string | undefined = process.env.AGENCY_HOST_BASE): AgencyHostBase | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.pathname !== '/' || u.search || u.hash || u.username || u.password) return null;
    return { protocol: u.protocol, hostname: u.hostname.toLowerCase(), port: u.port };
  } catch {
    return null;
  }
}

/** The agency slug a Host header names, or null when it is not one agency's host (legacy, admin, vercel.app, nested). */
export function agencySlugFromHost(host: string | null | undefined, base: AgencyHostBase | null = agencyHostBase()): string | null {
  if (!base || !host) return null;
  const hostname = (host.split(':')[0] ?? '').toLowerCase().replace(/\.$/, '');
  const suffix = `.${base.hostname}`;
  if (!hostname.endsWith(suffix)) return null;
  const label = hostname.slice(0, -suffix.length);
  // A nested name (a.b.<root>) leaves a dot in the label, which DNS_LABEL refuses.
  return isAllowedAgencySlug(label) ? label : null;
}

/** The origin of an agency's own host (no trailing slash), or null when the feature is off or the slug cannot be a host. */
export function agencyOrigin(slug: string | null | undefined, base: AgencyHostBase | null = agencyHostBase()): string | null {
  if (!base || !slug || !isAllowedAgencySlug(slug)) return null;
  return `${base.protocol}//${slug}.${base.hostname}${base.port ? `:${base.port}` : ''}`;
}

/**
 * On an agency's own host both consoles are served (ADR 0113, the user's D1): the path says which. The agent desk's
 * pages are `/assistant`, `/listings` and `/my-*` (apps/console/app/(agent)); every other page is the agency's.
 * The surface only picks a console's chrome and copy: whether this person may use it is still can()'s decision —
 * each route group's layout calls requireConsoleAccess(surface), and the APIs check `console:agency` before
 * taking 'agency' (allowedSurface).
 */
export function surfaceForPath(pathname: string): 'agent' | 'agency' {
  const first = `/${pathname.split('/')[1] ?? ''}`;
  return first === '/assistant' || first === '/listings' || first.startsWith('/my-') ? 'agent' : 'agency';
}

/**
 * An API call has no page path of its own: it is the surface of the page it came from — its Referer, believed only
 * from this same origin (the console sends strict-origin-when-cross-origin, so a same-origin fetch carries the
 * path). No usable Referer: 'agent', the narrower desk.
 */
export function surfaceForRequest(pathname: string, referer: string | null, origin: string): 'agent' | 'agency' {
  if (!pathname.startsWith('/api/')) return surfaceForPath(pathname);
  try {
    const from = new URL(referer ?? '');
    if (from.origin === origin) return surfaceForPath(from.pathname);
  } catch {
    // No Referer, or not a URL.
  }
  return 'agent';
}
