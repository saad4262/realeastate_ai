/**
 * The Supabase project this app signs in against (ADR 0151). The web app sets `NEXT_PUBLIC_AUTH_REALM=web` in its
 * next.config, so the website's accounts live in their own project and a console session is never a website one.
 * Both web variables or neither: half a pair would send one project's key to the other's URL.
 * shortcut: without the web pair the website falls back to the console's project (today's shared sign-in); production
 * gets the pair before the website accounts are moved.
 */
export function authProject(): { url: string; key: string } {
  const webUrl = process.env.NEXT_PUBLIC_WEB_SUPABASE_URL?.trim();
  const webKey = process.env.NEXT_PUBLIC_WEB_SUPABASE_PUBLISHABLE_KEY?.trim();
  const web = process.env.NEXT_PUBLIC_AUTH_REALM === 'web' && webUrl && webKey;
  const url = web ? webUrl : process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = web ? webKey : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  }
  return { url, key };
}

/** This project's cookie names (`sb-<ref>-auth-token…`, Supabase's default): sign-out deletes these, never the other realm's. */
export function authCookiePrefix(): string {
  try {
    return `sb-${new URL(authProject().url).hostname.split('.')[0]}-`;
  } catch {
    return 'sb-';
  }
}
