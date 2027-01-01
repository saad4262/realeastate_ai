import { assertNotProduction } from './production-guard';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { getDb } from './client';

config({ path: resolve(process.cwd(), '../../.env.local') });
config({ path: resolve(process.cwd(), '../../.env') });

/**
 * ADR 0151: move every website account (`user.realm = 'web'`) from the console's Supabase project into the website's
 * own, with the SAME id (our rows keep pointing at it) and the same bcrypt password hash (nobody resets a password).
 * Only after the website project holds the account is it deleted from the console's, so a run that stops halfway
 * leaves every account able to sign in somewhere, and a re-run carries on (an account already there counts as moved).
 *
 *   pnpm --filter @repo/db db:move-web-accounts            # dry run: counts only
 *   pnpm --filter @repo/db db:move-web-accounts --apply    # does it
 *
 * Production only with CONFIRM_PRODUCTION=<ref> (production-guard), after a backup. Prints counts and ids, never emails
 * or hashes.
 */
type Row = {
  id: string;
  email: string;
  encrypted_password: string | null;
  email_confirmed_at: Date | null;
  raw_user_meta_data: Record<string, unknown> | null;
};

async function main() {
  const apply = process.argv.includes('--apply');
  const databaseUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  assertNotProduction(databaseUrl);
  if (!databaseUrl) throw new Error('DATABASE_URL (or DIRECT_URL) is not set.');
  const consoleAuth = admin(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    'console',
  );
  const web = admin(
    process.env.NEXT_PUBLIC_WEB_SUPABASE_URL,
    process.env.WEB_SUPABASE_SERVICE_ROLE_KEY,
    'website',
  );
  if (consoleAuth.url === web.url)
    throw new Error('The website project is the console project: nothing to move.');
  const db = getDb(databaseUrl);

  const rows = (await db.execute(sql`
    select a.id, a.email, a.encrypted_password, a.email_confirmed_at, a.raw_user_meta_data
    from "user" u join auth.users a on a.id = u.id
    where u.realm = 'web' and not exists (select 1 from membership m where m.user_id = u.id)
    order by a.created_at`)) as unknown as Row[];
  console.log(
    `${rows.length} website account(s) still in the console project${apply ? '' : ' (dry run: add --apply)'}`,
  );
  if (!apply) return;

  let moved = 0;
  const failed: string[] = [];
  for (const r of rows) {
    try {
      if (!(await placed(web, r))) throw new Error('not created');
      const del = await call(consoleAuth, 'DELETE', `/auth/v1/admin/users/${r.id}`);
      if (!del.ok && del.status !== 404) throw new Error(`console delete ${del.status}`);
      moved += 1;
    } catch (err) {
      failed.push(`${r.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(`moved ${moved}; failed ${failed.length}`);
  for (const f of failed) console.log(`  ${f}`);
  if (failed.length) process.exitCode = 1;
}

/** The account is in the website project: created now, or already there from an earlier run (same id, same email). */
async function placed(web: Admin, r: Row): Promise<boolean> {
  const res = await call(web, 'POST', '/auth/v1/admin/users', {
    id: r.id,
    email: r.email,
    ...(r.encrypted_password ? { password_hash: r.encrypted_password } : {}),
    email_confirm: Boolean(r.email_confirmed_at),
    user_metadata: r.raw_user_meta_data ?? {},
  });
  if (res.ok) return true;
  const got = await call(web, 'GET', `/auth/v1/admin/users/${r.id}`);
  if (!got.ok) throw new Error(`website create ${res.status}`);
  const body = (await got.json()) as { email?: string };
  return body.email?.toLowerCase() === r.email.toLowerCase();
}

type Admin = { url: string; key: string };
function admin(url: string | undefined, key: string | undefined, name: string): Admin {
  if (!url?.trim() || !key?.trim())
    throw new Error(`The ${name} project's URL and service-role key are needed.`);
  return { url: url.trim().replace(/\/$/, ''), key: key.trim() };
}

function call(a: Admin, method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${a.url}${path}`, {
    method,
    headers: {
      apikey: a.key,
      authorization: `Bearer ${a.key}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20_000),
  });
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
