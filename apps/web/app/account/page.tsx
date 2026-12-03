import type { Metadata } from 'next';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { user as userTable } from '@repo/db';
import { listSchedules } from '@repo/core/schedules';
import { WebShell } from '../../components/web-shell';
import { ensureConsumerAccount } from '../../lib/account';
import { getWebDb } from '../../lib/db';
import { requireWebUser } from '../../lib/session';
import styles from './account.module.css';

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

  return (
    <WebShell account={{ signedIn: true }}>
      <main className={styles.page}>
        <header className={styles.head}>
          <span className={styles.avatar} aria-hidden>
            {initial}
          </span>
          <div className={styles.identity}>
            <h1 className={styles.title}>{row.name ?? 'Your account'}</h1>
            <p className={styles.email}>{row.email}</p>
          </div>
        </header>

        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Account</h2>
          <dl className={styles.rows}>
            <div className={styles.row}>
              <dt className={styles.key}>Name</dt>
              {/* No invented placeholder. A name we do not have is said to be
                  missing, and the fix is offered rather than described. */}
              <dd className={styles.value}>{row.name ?? <em className={styles.none}>Not set</em>}</dd>
            </div>
            <div className={styles.row}>
              <dt className={styles.key}>Email</dt>
              <dd className={styles.value}>{row.email}</dd>
            </div>
            <div className={styles.row}>
              <dt className={styles.key}>Member since</dt>
              <dd className={styles.value}>{monthYear(new Date(row.createdAt))}</dd>
            </div>
          </dl>
        </section>

        {/*
          Conversations with agencies (docs/adr/0016). No count here, on
          purpose: it would be one more query on every visit to a page most
          people open to change a password.
        */}
        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Messages</h2>
          <p className={styles.body}>Your enquiries, and every reply an agency has emailed you.</p>
          <Link href="/account/messages" className={styles.secondary}>
            Open messages
          </Link>
        </section>

        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Meetings and notifications</h2>
          <p className={styles.body}>Meetings agencies invited you to, with a Join button, and their latest emails.</p>
          <Link href="/account/meetings" className={styles.secondary}>
            Open meetings
          </Link>
        </section>

        {/* ADR 0080 C4. No count here: one more query on every visit; the page says. */}
        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Personal Property AI</h2>
          <p className={styles.body}>What the guide has learnt from what you do here — see it, change it, or forget it.</p>
          <Link href="/account/profile" className={styles.secondary}>
            Open profile
          </Link>
        </section>

        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Watching</h2>
          <p className={styles.body}>Addresses you follow — we tell you when they are listed, change price, go under offer or sell.</p>
          <Link href="/account/watching" className={styles.secondary}>
            Open watching
          </Link>
        </section>

        {/* ADR 0080 C8. Both off until switched on in Skills; the pages say so. */}
        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Tasks and automations</h2>
          <p className={styles.body}>Research done on a schedule with a report, and what to do when a home you follow changes. Nothing ever writes to an agent for you.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/account/tasks" className={styles.secondary}>
              Open tasks
            </Link>
            <Link href="/account/automations" className={styles.secondary}>
              Open automations
            </Link>
          </div>
        </section>

        {/* ADR 0080 C7. No count: For you is worked out when it opens. */}
        <section className={styles.card}>
          <h2 className={styles.cardLabel}>For you</h2>
          <p className={styles.body}>Homes that fit your Personal Property AI profile, each saying why — and how to find price reductions and long campaigns.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/account/for-you" className={styles.secondary}>
              Open for you
            </Link>
            <Link href="/opportunities?mine=1" className={styles.secondary}>
              Opportunities
            </Link>
          </div>
        </section>

        {/* ADR 0080 C6. No count here, as the others. */}
        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Inspection notes</h2>
          <p className={styles.body}>Your checklist, notes and photos from each open home. Only you can see them.</p>
          <Link href="/account/inspections" className={styles.secondary}>
            Open inspection notes
          </Link>
        </section>

        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Saved homes</h2>
          <p className={styles.body}>Homes you saved, with your own notes. Only you can see them.</p>
          <Link href="/account/shortlist" className={styles.secondary}>
            Open saved homes
          </Link>
        </section>

        {/* ADR 0080. No count of skills on: it would be one more query, and the page itself says. */}
        <section className={styles.card}>
          <h2 className={styles.cardLabel}>AI skills</h2>
          <p className={styles.body}>Choose what the property guide may do for you, and turn each skill on or off.</p>
          <Link href="/account/skills" className={styles.secondary}>
            Open skills
          </Link>
        </section>

        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Saved searches</h2>
          <p className={styles.body}>
            {schedules.length === 0
              ? 'You have no saved searches yet.'
              : `${schedules.length} saved ${schedules.length === 1 ? 'search' : 'searches'}, ${active} running.`}
          </p>
          <Link href="/account/automations" className={styles.secondary}>
            {schedules.length === 0 ? 'Set one up' : 'Manage them'}
          </Link>
        </section>

        <section className={styles.card}>
          <h2 className={styles.cardLabel}>Security</h2>
          <p className={styles.body}>
            A new password signs you out on your other devices. Lost a phone or used a shared
            computer? Sign out everywhere, this device included.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/reset" className={styles.secondary}>
              Change password
            </Link>
            {/* PLATFORM-PLAN 1.22. POST, like Log out below. */}
            <form method="post" action="/sign-out">
              <input type="hidden" name="scope" value="global" />
              <button type="submit" className={styles.secondary}>
                Sign out of all devices
              </button>
            </form>
          </div>
        </section>

        {/*
          A form, not a link.

          /sign-out is POST only, and deliberately: Next prefetches links in
          the viewport, so a GET version would sign people out for scrolling
          past it. The form has no client JavaScript and works with it off.
        */}
        <form method="post" action="/sign-out" className={styles.signOut}>
          <button type="submit" className={styles.danger}>
            Log out
          </button>
          <span className={styles.signOutNote}>
            You will stay signed in on any other device.
          </span>
        </form>
        {/* PLATFORM-PLAN 5.12: deleting is a page of its own, with what goes and what stays, then a typed confirmation. */}
        <p className={styles.signOutNote}>
          <Link href="/account/delete">Delete my account</Link>
        </p>
      </main>
    </WebShell>
  );
}
