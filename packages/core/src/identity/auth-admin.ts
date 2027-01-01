import type { user } from '@repo/db';

/** ADR 0151: a console account or a website account. */
export type Realm = (typeof user.$inferSelect)['realm'];

/** The website has its own Supabase project (both public variables set); otherwise it still shares the console's. */
export function webAuthSeparate(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.NEXT_PUBLIC_WEB_SUPABASE_URL?.trim() &&
    env.NEXT_PUBLIC_WEB_SUPABASE_PUBLISHABLE_KEY?.trim(),
  );
}

/** The admin API (URL + service-role key) of the project a realm's accounts live in; null when not configured. */
export function authAdminProject(
  realm: Realm,
  env: NodeJS.ProcessEnv = process.env,
): { url: string; key: string } | null {
  const web = realm === 'web' && webAuthSeparate(env);
  const url = (web ? env.NEXT_PUBLIC_WEB_SUPABASE_URL : env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const key = (web ? env.WEB_SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  return url && key ? { url, key } : null;
}

/**
 * Has this website account confirmed its email? Asked of the website's own project once it has one (its accounts are
 * not in this database's `auth.users`); null when that project is not set up, so the caller reads `auth.users`.
 * Any answer but a confirmed account is "no": a review is refused, never let through on a failed call.
 */
export async function webEmailConfirmed(
  userId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean | null> {
  if (!webAuthSeparate(env)) return null;
  const admin = authAdminProject('web', env);
  if (!admin) return false;
  const res = await fetch(`${admin.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: { apikey: admin.key, authorization: `Bearer ${admin.key}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) return false;
  const body = (await res.json().catch(() => null)) as {
    email_confirmed_at?: string | null;
  } | null;
  return Boolean(body?.email_confirmed_at);
}
