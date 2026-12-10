import type { Metadata } from 'next';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { user as userTable } from '@repo/db';
import { listSchedules } from '@repo/core/schedules';
import { WebShell } from '../../components/web-shell';
import { Icon } from '../../components/icons';
import { ACCOUNT_NAV } from '../../lib/account-nav';
import { ensureConsumerAccount } from '../../lib/account';
import { getWebDb } from '../../lib/db';
import { requireWebUser } from '../../lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your account',
  // Nobody else's account is at a guessable URL, but this page names a real
  // person and an address; it has no business in an index either way.
  robots: { index: false, follow: false },
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "March 2026". A join date is a month, not a timestamp. */
function monthYear(date: Date): string {
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * The profile page, and the only place the session can be ended.
 *
 * ## Why this is a page and not a dropdown in the header
 *
 * The header sits on every route. A menu there would need client JavaScript
 * in the single most widely rendered component on the site, or a `<details>`
 * panel that cannot close when you click away from it without the same
 * JavaScript. Neither is worth it for a control most people press twice a
 * year, and a page can hold things a menu never could — what the account
 * is, what it owns, and how to leave.
 *
 * ## Where the values come from
 *
 * `public.user`, not the middleware headers. The headers are the session and
 * are right about *who* is asking, which is why `requireWebUser` gates on
 * them; but the name is a profile field that `ensureAppUser` keeps with
 * `coalesce`, and the row is the record. Reading the JWT's copy would show a
 * stale name after any future profile edit and would be a second source of
 * truth for the same field (#8, in spirit).
 */
export default async function AccountPage() {
  // Middleware already redirects an anonymous visitor, so this is a backstop
  // for a matcher gap rather than the gate — see requireWebUser.
  await requireWebUser('/account');
  const session = await ensureConsumerAccount();
  if (!session) return null;

  const db = getWebDb();

  // Two independent reads, started together (§ 5). Both are known-count: one
  // row by primary key, and the caller's own schedules.
  const [[row], schedules] = await Promise.all([
    db
      .select({ email: userTable.email, name: userTable.name, createdAt: userTable.createdAt })
      .from(userTable)
      .where(eq(userTable.id, session.id))
      .limit(1),
    listSchedules(db, { userId: session.id }),
  ]);

  // ensureConsumerAccount just upserted this row, so its absence is a
  // database that changed under us mid-request rather than a missing account.
  if (!row) return null;

  const active = schedules.filter((s) => s.status === 'active').length;
  const initial = (row.name ?? row.email).trim().charAt(0).toUpperCase();

  const button = 'rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-ink';

  return (
    <WebShell account={{ signedIn: true }}>
      <main className="mx-auto w-full max-w-5xl pb-16 pt-8">
        <header className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-card p-6">
          <span className="grid size-16 flex-none place-items-center rounded-full bg-brand font-display text-3xl font-semibold text-brand-ink" aria-hidden>
            {initial}
          </span>
          <div className="min-w-[12rem] flex-1">
            <h1 className="m-0 break-words font-display text-2xl font-semibold sm:text-3xl tracking-tight text-ink">{row.name ?? 'Your account'}</h1>
            <p className="m-0 break-all text-ink-soft">{row.email}</p>
            {/* No invented placeholder: a name we do not have is said to be missing. */}
            <p className="m-0 mt-1 text-sm text-ink-faint">
              Member since {monthYear(new Date(row.createdAt))}
              {row.name ? null : ' · Your name is not set yet'}
            </p>
          </div>
          {/*
            A form, not a link.

            /sign-out is POST only, and deliberately: Next prefetches links in
            the viewport, so a GET version would sign people out for scrolling
            past it. The form has no client JavaScript and works with it off.
          */}
          <form method="post" action="/sign-out">
            <button type="submit" className={button}>
              Log out
            </button>
          </form>
        </header>

        {/*
          Saved searches are the one count here: they come with the schedules this page already reads. The rest have
          no count, on purpose: each would be one more query on every visit to a page most people open to change a
          password, and each page says it itself.
        */}
        <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 flex-none place-items-center rounded-xl bg-card text-brand">
              <Icon name="bell" className="size-5" />
            </span>
            <div>
              <h2 className="m-0 text-base font-semibold text-ink">Saved searches</h2>
              <p className="m-0 text-sm text-ink-soft">
                {schedules.length === 0
                  ? 'None yet. Save any search and we email you the new homes.'
                  : `${schedules.length} saved ${schedules.length === 1 ? 'search' : 'searches'}, ${active} running.`}
              </p>
            </div>
          </div>
          <Link href={schedules.length === 0 ? '/search' : '/account/automations'} className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-ink">
            {schedules.length === 0 ? 'Start a search' : 'Manage them'}
          </Link>
        </section>

        {/* Columns, not a grid: one group of five beside three of two balances without a gap. */}
        <div className="mt-8 gap-6 md:columns-2">
          {ACCOUNT_NAV.map((g) => (
            <section key={g.title} className="mb-6 break-inside-avoid">
              <h2 className="mb-3 mt-0 text-xs font-bold uppercase tracking-wider text-ink-soft">{g.title}</h2>
              <ul className="m-0 list-none divide-y divide-line-subtle overflow-hidden rounded-2xl border border-line bg-card p-0">
                {g.items.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-sunken">
                      <span className="grid size-10 flex-none place-items-center rounded-xl bg-brand-soft text-brand">
                        <Icon name={i.icon} className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-ink">{i.label}</span>
                        <span className="block text-sm text-ink-soft">{i.blurb}</span>
                      </span>
                      <span className="text-lg text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden>
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section className="mt-2">
          <h2 className="mb-3 mt-0 text-xs font-bold uppercase tracking-wider text-ink-soft">Sign-in and security</h2>
          <ul className="m-0 list-none divide-y divide-line-subtle rounded-2xl border border-line bg-card p-0">
            <li className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="min-w-[14rem] flex-1">
                <p className="m-0 font-semibold text-ink">Password</p>
                <p className="m-0 text-sm text-ink-soft">A new password signs you out on your other devices.</p>
              </div>
              <Link href="/reset" className={button}>
                Change password
              </Link>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="min-w-[14rem] flex-1">
                <p className="m-0 font-semibold text-ink">Signed-in devices</p>
                <p className="m-0 text-sm text-ink-soft">
                  Lost a phone or used a shared computer? Sign out everywhere, this device included. Log out above only
                  signs out this device.
                </p>
              </div>
              {/* PLATFORM-PLAN 1.22. POST, like Log out above. */}
              <form method="post" action="/sign-out">
                <input type="hidden" name="scope" value="global" />
                <button type="submit" className={button}>
                  Sign out of all devices
                </button>
              </form>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="min-w-[14rem] flex-1">
                <p className="m-0 font-semibold text-ink">Delete account</p>
                <p className="m-0 text-sm text-ink-soft">See what goes and what stays before you confirm.</p>
              </div>
              {/* PLATFORM-PLAN 5.12: deleting is a page of its own, with what goes and what stays, then a typed confirmation. */}
              <Link href="/account/delete" className="rounded-full border border-alert px-4 py-2 text-sm font-semibold text-alert hover:bg-alert-soft">
                Delete my account
              </Link>
            </li>
          </ul>
        </section>
      </main>
    </WebShell>
  );
}
