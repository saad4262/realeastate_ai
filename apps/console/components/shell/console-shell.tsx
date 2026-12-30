import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import type { ConsoleChrome } from '../../lib/require-console-access';
import { AssistantRoute } from '@/components/assistant/assistant-route';
import { LiveRefresh } from '@/components/live-refresh';
import { AutomationStatusButton } from '@/components/automations/automation-status';
import { SkillsStatusButton } from '@/components/automations/skills-status';
import { HelpWidget } from '@/components/help/help-widget';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { cookies } from 'next/headers';
import { listAssistantConversations } from '@repo/core/assistant';
import { AI_AGENT_FAVS_COOKIE, aiAgentsFor, parseAgentFavourites } from '@repo/core/ai-agents/catalog';
import { holderOf } from '@repo/core/skill-switches';
import { getConsoleDb } from '../../lib/db';
import { loadActor } from '../../lib/load-actor';
import { HomeLink } from './home-link';
import { MobileNavButton } from './mobile-nav';
import { NavList } from './nav-list';
import { LiveCount, LiveCountsSeed } from './live-counts';
import { RecentsList } from './recents-list';
import { SendsPausedBanner } from './sends-paused-banner';
import { SHELLS, type MyAgentLink, type ShellSurface } from './surfaces';
import styles from './console-shell.module.css';

/**
 * The console chrome — one shell for both sides (CLAUDE.md #9). The agency
 * console and the agent desk pass their surface; what differs between them
 * (nav, home, a few words) is surfaces.ts. A Server Component.
 *
 * This whole file used to be a client component, and all 292 lines of it went
 * to the browser so that one string comparison could pick a CSS class. Only
 * that comparison needs usePathname, and it now lives in NavList; the sidebar,
 * the brand block, the search boxes, the profile footer and the entire topbar
 * are markup and render on the server.
 *
 * The three readers below were client-only for a subtler reason that turned out
 * not to be a reason at all. They called `use(chrome)` to unwrap the promise the
 * layout deliberately does not await — but `use` is not what makes that work.
 * A Server Component can simply `await` the same promise inside its own
 * Suspense boundary and stream exactly the same way, for no JavaScript. The
 * shell still paints before the database answers; that was always Suspense
 * doing the work, not the hook.
 */
type ConsoleShellProps = {
  surface: ShellSurface;
  children: ReactNode;
  /** From middleware's headers — costs nothing, so the shell paints at once. */
  userLabel: string;
  /** Middleware's verified user id — what Recents reads conversations for. */
  userId: string;
  /**
   * Agency name, role and counts, still in flight.
   *
   * Awaiting these in the layout held the whole console — sidebar, nav and the
   * page's own skeleton — behind one round trip to the database region. They
   * arrive as a promise instead, and the three places that read them sit behind
   * their own Suspense boundaries.
   */
  chrome: Promise<ConsoleChrome>;
};

export function ConsoleShell({ surface, children, userLabel, userId, chrome }: ConsoleShellProps) {
  const shell = SHELLS[surface];
  const initials = userLabel
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} id="console-sidebar">
        <div className={styles.sidebarTop}>
          <div className={styles.brandRow}>
            <Link href={shell.home} className={styles.brandLeft}>
              <Suspense fallback={<BrandFallback />}>
                <Brand chrome={chrome} fallback={shell.brandFallback} />
              </Suspense>
            </Link>
          </div>

          <div className={styles.sideSearch}>
            <span className={styles.sideSearchIcon} aria-hidden>
              <span className={styles.glyphSm}>search</span>
            </span>
            <input
              className={styles.sideSearchInput}
              placeholder="Search directory..."
              type="search"
              aria-label="Search directory"
            />
            <kbd className={styles.cmdK}>⌘K</kbd>
          </div>

          {/*
            The nav paints immediately with no badge, and the badge streams in
            behind it — the same Suspense shape Brand and Ticker use. Waiting on
            the database to draw the sidebar would undo the whole reason the
            chrome is a Server Component.
          */}
          <Suspense fallback={<NavList surface={surface} />}>
            <NavWithCounts surface={surface} chrome={chrome} userId={userId} />
          </Suspense>

          {/* The assistant's conversations, under the nav (the user, 2026-12-25); they stream in like the badges. */}
          <Suspense fallback={<RecentsFallback />}>
            <Recents userId={userId} home={shell.home} />
          </Suspense>
        </div>

        <div className={styles.sidebarFoot}>
          {shell.helpHref ? (
            <Link href={shell.helpHref} className={styles.navLink}>
              <span className={styles.glyph} aria-hidden>
                help_outline
              </span>
              <span>Help &amp; Support</span>
            </Link>
          ) : null}
          <div className={styles.profile}>
            <div className={styles.avatar}>{initials}</div>
            <div className={styles.profileMeta}>
              <div className={styles.profileName}>{userLabel}</div>
              <Suspense fallback={<div className={`${styles.profileRole} ${styles.shimmerLine}`} />}>
                <ProfileRole chrome={chrome} />
              </Suspense>
            </div>
            <span className={styles.profileOnline} aria-hidden />
          </div>
        </div>
      </aside>

      <div className={styles.mainCol}>
        <header className={styles.topbar}>
          <MobileNavButton />
          <div className={styles.searchWrap}>
            <span className={styles.searchIcon}>
              <span className={styles.glyphSm} aria-hidden>
                search
              </span>
            </span>
            <input
              className={styles.searchInput}
              placeholder={shell.omniPlaceholder}
              type="search"
              aria-label="Omni search"
            />
            <kbd className={styles.searchKbd}>⌘F</kbd>
          </div>

          {/*
            This strip used to show invented market figures (a clearance rate,
            a metro median). Numbers come from SQL or they do not get shown —
            these are the agency's own, counted by the chrome's own statement
            (loadHeaderCounts), which the gate and the page never wait for.
          */}
          {shell.ticker ? (
            <div className={styles.ticker} role="group" aria-label="Agency summary">
              <Suspense fallback={<span className={styles.shimmerLine} style={{ width: '13rem' }} />}>
                <Ticker chrome={chrome} />
              </Suspense>
            </div>
          ) : null}

          <div className={styles.topActions}>
            {shell.automations ? (
              <>
                <SkillsStatusButton paths={shell.automations} className={styles.panelBtn} glyphClassName={styles.glyph} textClassName={styles.panelBtnText} />
                <AutomationStatusButton paths={shell.automations} className={styles.panelBtn} glyphClassName={styles.glyph} textClassName={styles.panelBtnText} />
              </>
            ) : null}
            <NotificationBell className={styles.iconBtn} glyphClassName={styles.glyph} />
            {/* A new conversation is the home page with no `?c=` — see assistant-home.tsx. */}
            <HomeLink home={shell.home} href={shell.home} className={styles.aiBtn}>
              <span className={styles.glyph} aria-hidden>
                add
              </span>
              <span className={styles.aiBtnText}>New chat</span>
            </HomeLink>
          </div>
        </header>

        <div className={styles.content}>
          {/* PLATFORM-PLAN 3.7: streams in with the chrome; nothing renders while sends run normally. */}
          <Suspense fallback={null}>
            <SendsPaused chrome={chrome} />
          </Suspense>
          {children}
        </div>
      </div>
      {/* New mail, team messages and the bell show up without a reload (ADR 0035). */}
      <LiveRefresh />
      <AssistantRoute home={shell.home} />
      {surface !== 'admin' ? <HelpWidget surface={surface} groups={shell.groups} /> : null}
    </div>
  );
}

/**
 * The three places the chrome's data surfaces.
 *
 * All of them await the same promise, which React resolves once, so the sidebar
 * brand, the profile role and the header counts fill in together — and the
 * shell around them never waits on any of it.
 */
async function Brand({ chrome, fallback }: { chrome: Promise<ConsoleChrome>; fallback: string }) {
  const { agencyName } = await chrome;
  // Initials stand in for a logo until agency branding is uploadable.
  const initials =
    (agencyName ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'LA';

  return (
    <>
      <div className={styles.logo}>{initials}</div>
      <div>
        <div className={styles.brandName}>LocalAgentHub</div>
        <div className={styles.brandSub}>{agencyName ?? fallback}</div>
      </div>
    </>
  );
}

function BrandFallback() {
  return (
    <>
      <div className={styles.logo}>LA</div>
      <div>
        <div className={styles.brandName}>LocalAgentHub</div>
        <div className={`${styles.brandSub} ${styles.shimmerLine}`} />
      </div>
    </>
  );
}

/**
 * Recents: this person's own assistant conversations (kept 30 days); core
 * narrows to the signed-in person. One query: the actor comes from the
 * per-request cache the chrome and the gate already filled — not from the
 * panel's server action, which would add a listing_agent read nothing here
 * uses. Decorative chrome must never blank the shell, so a failure is an empty
 * list, not a throw.
 */
async function Recents({ userId, home }: { userId: string; home: string }) {
  const rows = await loadActor(userId)
    .then((actor) => (actor ? listAssistantConversations(getConsoleDb(), actor, new Date(), 50) : []))
    .catch(() => []);
  return <RecentsList home={home} rows={rows.map((r) => ({ id: r.id, title: r.title, chatScope: r.chatScope }))} />;
}

function RecentsFallback() {
  return (
    <div className={styles.recents}>
      <div className={styles.sectionLabel}>Recents</div>
      <span className={styles.shimmerLine} style={{ width: '80%', margin: '0.375rem 0.75rem' }} />
      <span className={styles.shimmerLine} style={{ width: '60%', margin: '0.375rem 0.75rem' }} />
    </div>
  );
}

async function SendsPaused({ chrome }: { chrome: Promise<ConsoleChrome> }) {
  const { sendsPaused } = await chrome;
  return sendsPaused ? <SendsPausedBanner reason={sendsPaused.reason} mayResume={sendsPaused.mayResume} /> : null;
}

async function ProfileRole({ chrome }: { chrome: Promise<ConsoleChrome> }) {
  const { userRole } = await chrome;
  return <div className={styles.profileRole}>{userRole}</div>;
}

/**
 * The nav, once the counts are known.
 *
 * `summary.newOffers` is already zero for anyone `lead:read_offer` refuses —
 * decided in load-actor.ts by can(), not here. This component must never make
 * that decision itself (#2); it only draws the numbers it is handed, on the
 * items surfaces.ts says carry them.
 */
async function NavWithCounts({ surface, chrome, userId }: { surface: ShellSurface; chrome: Promise<ConsoleChrome>; userId: string }) {
  const [{ summary }, myAgents] = await Promise.all([chrome, loadMyAgents(surface, userId)]);
  return (
    <>
      <LiveCountsSeed counts={summary} />
      <NavList
        surface={surface}
        newOffers={summary.newOffers}
        unreadMail={summary.unreadMail}
        unreadTeam={summary.unreadTeam}
        myAgents={myAgents}
      />
    </>
  );
}

/**
 * My Agents (ADR 0132): the hearts in this browser's cookie, cut down to the agents this person may see — an agent
 * never sees an Agency-only skill, whatever the cookie says. The actor is the per-request one the chrome already
 * loaded; decorative chrome never blanks the shell, so a failure is no list.
 */
async function loadMyAgents(surface: ShellSurface, userId: string): Promise<MyAgentLink[]> {
  if (surface === 'admin') return [];
  const keys = parseAgentFavourites((await cookies()).get(AI_AGENT_FAVS_COOKIE)?.value);
  if (!keys.length) return [];
  const actor = await loadActor(userId).catch(() => null);
  if (!actor) return [];
  const base = surface === 'agency' ? '/ai-agents' : '/my-ai-agents';
  const visible = new Map(aiAgentsFor(holderOf(actor.membershipRole)).map((a) => [a.key, a]));
  return keys.flatMap((k) => {
    const a = visible.get(k);
    return a ? [{ href: `${base}/${a.slug}`, name: a.name, icon: a.icon }] : [];
  });
}

async function Ticker({ chrome }: { chrome: Promise<ConsoleChrome> }) {
  const { summary } = await chrome;

  return (
    <>
      <span>
        <span className={styles.tickerMuted}>Live listings: </span>
        <span className={styles.tickerVal}><LiveCount name="liveListings" initial={summary.liveListings} /></span>
      </span>
      <span className={styles.tickerSep} />
      <span>
        <span className={styles.tickerMuted}>Team: </span>
        <span className={styles.tickerVal}><LiveCount name="members" initial={summary.members} /></span>
      </span>
      {summary.pendingInvites > 0 ? (
        <>
          <span className={styles.tickerSep} />
          <span>
            <span className={styles.tickerMuted}>Invites pending: </span>
            <span className={styles.tickerVal}><LiveCount name="pendingInvites" initial={summary.pendingInvites} /></span>
          </span>
        </>
      ) : null}
    </>
  );
}
