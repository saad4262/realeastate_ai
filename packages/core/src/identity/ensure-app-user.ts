import { sql } from 'drizzle-orm';
import { user, type Db } from '@repo/db';
import { authAdminProject, webAuthSeparate, type Realm } from './auth-admin';

/**
 * Mirror of a Supabase `auth.users` row into `public.user`.
 * `id` is always the auth user id — never generated here (ADR 0004/0006).
 */
export type AppUserInput = {
  id: string;
  email: string;
  /** ADR 0151: the website writes `web`, the console `console`. Set on insert only: an id never changes realm. */
  realm: Realm;
  name?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
};

/**
 * Idempotently mirror the signed-in auth user into `public.user`.
 * Existing non-null values win over nulls, so a later sign-in never wipes a profile.
 */
export async function ensureAppUser(
  db: Db,
  input: AppUserInput,
): Promise<{ userId: string }> {
  const email = input.email.trim().toLowerCase();
  try {
    await upsert(db, input, email);
  } catch (err) {
    // `user.email` is unique. A row already holding this address under ANOTHER
    // id is what an auth account leaves behind when it is deleted: the email is
    // free in Supabase again, and a new sign-up with it could never get its
    // row — every account page failed for it. Free the address from a row
    // whose auth account no longer exists, and try once more. Its data stays
    // on the old id: a new account with the same address is not entitled to
    // the old one's saved searches or messages.
    if (!isEmailConflict(err) || !(await releaseOrphanedEmail(db, email, input.id, input.realm))) throw err;
    await upsert(db, input, email);
  }
  return { userId: input.id };
}

function isEmailConflict(err: unknown): boolean {
  const e = err as { code?: string; constraint_name?: string; constraint?: string; message?: string };
  return e?.code === '23505' && /email/.test(`${e.constraint_name ?? e.constraint ?? ''} ${e.message ?? ''}`);
}

/** Rename the address off a row (same realm) whose auth account is gone. True when one was freed. */
async function releaseOrphanedEmail(db: Db, email: string, newId: string, realm: Realm): Promise<boolean> {
  // ADR 0151: website accounts live in their own project once it is set up, so `auth.users` here cannot answer for them.
  if (realm === 'web' && webAuthSeparate()) {
    const rows = await db.execute<{ id: string }>(sql`select id from "user" where lower(email) = ${email} and id <> ${newId} and realm = 'web'`);
    const gone: string[] = [];
    for (const r of rows) if (!(await webAuthUserExists(r.id))) gone.push(r.id);
    if (!gone.length) return false;
    const freed = await db.execute<{ id: string }>(sql`
      update "user" set email = 'orphaned+' || id || '@invalid.local', updated_at = now()
      where id in (${sql.join(gone.map((id) => sql`${id}::uuid`), sql`, `)}) returning id`);
    return freed.length > 0;
  }
  const freed = await db.execute<{ id: string }>(sql`
    update "user" u
    set email = 'orphaned+' || u.id || '@invalid.local', updated_at = now()
    where lower(u.email) = ${email}
      and u.id <> ${newId}
      and u.realm = ${realm}
      and not exists (select 1 from auth.users a where a.id = u.id)
    returning u.id
  `);
  return freed.length > 0;
}

/** True unless the website project says the account is gone (404). Unknown answers keep the row: never free by guess. */
async function webAuthUserExists(id: string): Promise<boolean> {
  const admin = authAdminProject('web');
  if (!admin) return true;
  const res = await fetch(`${admin.url}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    headers: { apikey: admin.key, authorization: `Bearer ${admin.key}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return res?.status !== 404;
}

async function upsert(db: Db, input: AppUserInput, email: string): Promise<void> {
  await db
    .insert(user)
    .values({
      id: input.id,
      email,
      realm: input.realm,
      name: input.name ?? null,
      phone: input.phone ?? null,
      avatarUrl: input.avatarUrl ?? null,
    })
    .onConflictDoUpdate({
      target: user.id,
      set: {
        email,
        name: sql`coalesce(excluded.name, ${user.name})`,
        phone: sql`coalesce(excluded.phone, ${user.phone})`,
        avatarUrl: sql`coalesce(excluded.avatar_url, ${user.avatarUrl})`,
        updatedAt: sql`now()`,
      },
      // Only when something changes (V1-PERFORMANCE-PLAN step 6): every account page calls this, and an unconditional
      // update wrote a row version, WAL and a row lock on each page view of an unchanged account.
      setWhere: sql`${user.email} is distinct from excluded.email
        or coalesce(excluded.name, ${user.name}) is distinct from ${user.name}
        or coalesce(excluded.phone, ${user.phone}) is distinct from ${user.phone}
        or coalesce(excluded.avatar_url, ${user.avatarUrl}) is distinct from ${user.avatarUrl}`,
    });
}
