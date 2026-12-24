/**
 * What differs between the two consoles' chrome — and nothing else does.
 *
 * agents.* and agency.* are one app (CLAUDE.md #9), so they share one shell
 * (console-shell.tsx) and one stylesheet; this is the only place the two
 * sides say different things. Which pages exist, what each person may do on
 * them and what the assistant may do for them are still decided per request
 * by can() — none of that lives here.
 *
 * Plain data, no 'use client': read by the server shell and the client nav.
 */

import type { AutomationPaths } from '@repo/core/automation-status/links';

export type ShellSurface = 'agency' | 'agent' | 'admin';

/** The chrome's counts a nav item may show as a badge — all from SQL, already narrowed by can(). */
export type NavCount = 'newOffers' | 'unreadMail' | 'unreadTeam';

export type NavItem = {
  href: string;
  label: string;
  icon: string;
  count?: NavCount;
  /** Leads' offer badge is a number on its own; the unread ones are announced as "N unread". */
  countLabel?: 'unread';
  badge?: string;
  badgeTone?: 'blue';
  /** Not a page: a button that POSTs to /sign-out (components/sign-out-button.tsx). */
  signOut?: true;
  /** Drawn indented under the item before it (the admin's Agents under Agencies). */
  sub?: true;
  /** The AI Agents directory (ADR 0132): the person's hearted agents are listed under it as "My Agents". */
  myAgents?: true;
};

/** One hearted AI agent in the sidebar (ADR 0132). */
export type MyAgentLink = { href: string; name: string; icon: string };

/** Last in each console's Settings group — where an account is left, not the profile footer. */
const SIGN_OUT: NavItem = { href: '/sign-out', label: 'Sign out', icon: 'logout', signOut: true };

/** Two-step sign-in and "Sign out of all devices" (PLATFORM-PLAN 1.3, 1.22): one page on every surface. */
const SECURITY: NavItem = { href: '/security', label: 'Security', icon: 'shield_lock' };

/**
 * A section of the sidebar (ADR 0057). A labelled group has a heading that
 * collapses it; one without a label is always shown and has no heading.
 */
export type NavGroup = {
  label?: string;
  items: NavItem[];
};

export type ShellConfig = {
  /** The assistant home: where "+ New chat", the brand and Recents go. Middleware lands people here. */
  home: string;
  /** Where the Activity panel's rows go (ADR 0088). Absent: this console has no panel. */
  automations?: AutomationPaths;
  navLabel: string;
  /**
   * The nav, in the brief's order: Daily work · People · Properties · Marketing ·
   * Automation · Knowledge & insights · Money · Settings. Both consoles use the
   * same group names; each lists only pages that exist on its side.
   */
  groups: NavGroup[];
  /** The group that starts open beside the one holding the current page. */
  openByDefault?: string;
  /** The brand's second line before the agency name arrives, or without one. */
  brandFallback: string;
  omniPlaceholder: string;
  /** The agency summary strip in the top bar — agency-wide counts, so agency side only. */
  ticker: boolean;
  helpHref?: string;
};

export const SHELLS: Record<ShellSurface, ShellConfig> = {
  agency: {
    home: '/overview',
    automations: { home: '/overview', email: '/bulk-email', sms: '/bulk-sms', skills: '/skills' },
    navLabel: 'Agency',
    groups: [
      {
        items: [
          { href: '/live-hub', label: 'Live Hub', icon: 'sensors' },
          // ADR 0135: every channel's conversations in one place, answered from there.
          { href: '/communication', label: 'Communication Centre', icon: 'forum' },
          // ADR 0132: every skill as its own AI agent; the hearted ones follow as "My Agents".
          { href: '/ai-agents', label: 'AI Agents', icon: 'smart_toy', myAgents: true },
          { href: '/overview', label: 'Overview', icon: 'home' },
        ],
      },
      {
        label: 'Daily work',
        items: [
          { href: '/leads', label: 'Leads', icon: 'filter_alt', count: 'newOffers' },
          { href: '/inbox', label: 'Inbox', icon: 'mail', count: 'unreadMail', countLabel: 'unread' },
          { href: '/missed-calls', label: 'Missed calls', icon: 'phone_missed' },
          { href: '/social', label: 'Social inbox', icon: 'chat' },
          { href: '/calendar', label: 'Calendar', icon: 'calendar_today' },
          { href: '/messages', label: 'Team messages', icon: 'forum', count: 'unreadTeam', countLabel: 'unread' },
        ],
      },
      {
        label: 'People',
        items: [
          { href: '/customers', label: 'CRM & Contacts', icon: 'contacts' },
          { href: '/team', label: 'Agents & Team', icon: 'groups' },
          // ADR 0083: who looked at the agency's own listings.
          { href: '/listing-activity', label: 'Listing activity', icon: 'visibility' },
        ],
      },
      {
        label: 'Properties',
        items: [
          // ADR 0065: every address the agency has a record of, with everything on it.
          { href: '/properties', label: 'Properties', icon: 'location_city' },
          { href: '/live-listings', label: 'Listings', icon: 'real_estate_agent' },
          // ADR 0063: every sale from appraisal to settlement.
          { href: '/pipeline', label: 'Pipeline', icon: 'view_kanban' },
        ],
      },
      {
        label: 'Marketing',
        items: [
          { href: '/bulk-email', label: 'Bulk email', icon: 'forward_to_inbox' },
          { href: '/bulk-sms', label: 'Bulk SMS', icon: 'sms' },
          { href: '/social-posts', label: 'Social posts', icon: 'share' },
          { href: '/marketing', label: 'Marketing & Reviews', icon: 'campaign' },
          // ADR 0128: reviews written on this site, to read and reply.
          { href: '/reviews', label: 'Reviews', icon: 'reviews' },
        ],
      },
      // Workflows are the Automations tab of Skills (ADR 0058).
      {
        label: 'Automation',
        items: [
          // ADR 0131: the chat that schedules with every skill, and its pages.
          { href: '/overview?chat=automation', label: 'Automation Agent', icon: 'autorenew' },
          { href: '/automations', label: 'Automations', icon: 'event_repeat' },
          { href: '/control-centre', label: 'Control Centre', icon: 'monitoring' },
          { href: '/skills', label: 'Skills', icon: 'auto_awesome' },
        ],
      },
      {
        label: 'Knowledge & insights',
        items: [
          { href: '/knowledge', label: 'Knowledge base', icon: 'menu_book' },
          { href: '/projects', label: 'Projects', icon: 'folder_open' },
          // Not /site-activity: that is the admin console's, and the agency host sends it home.
          { href: '/insights', label: 'Insights', icon: 'analytics' },
        ],
      },
      // ADR 0064: commission earned and expected; trust accounting stays in the agency's trust software.
      { label: 'Money', items: [{ href: '/finance', label: 'Finance', icon: 'account_balance' }] },
      {
        label: 'Settings',
        items: [
          { href: '/settings/integrations', label: 'Connectors', icon: 'hub' },
          { href: '/settings', label: 'Settings', icon: 'settings' },
          SECURITY,
          SIGN_OUT,
        ],
      },
    ],
    openByDefault: 'Daily work',
    brandFallback: 'No agency yet',
    omniPlaceholder: 'Search agent name, REINSW licence, suburb specialist, or sales volume...',
    ticker: true,
    helpHref: '/settings',
  },
  agent: {
    home: '/assistant',
    automations: { home: '/assistant', email: '/my-bulk-email', sms: '/my-bulk-sms', skills: '/my-skills' },
    navLabel: 'Agent',
    // The agency's groups, holding the agent's own pages. Offers is not here: it was a link to
    // nothing, and offers are worked in Leads (ADR 0057).
    groups: [
      // ADR 0132: every skill as its own AI agent; the hearted ones follow as "My Agents".
      // ADR 0135: their email and texts in one place, answered from there.
      { items: [{ href: '/my-communication', label: 'Communication Centre', icon: 'forum' }, { href: '/my-ai-agents', label: 'AI Agents', icon: 'smart_toy', myAgents: true }] },
      {
        label: 'Daily work',
        items: [
          { href: '/my-leads', label: 'Leads', icon: 'person_search' },
          { href: '/my-inbox', label: 'Inbox', icon: 'mail', count: 'unreadMail', countLabel: 'unread' },
          { href: '/my-missed-calls', label: 'Missed calls', icon: 'phone_missed' },
          { href: '/my-calendar', label: 'Calendar', icon: 'event' },
          { href: '/my-messages', label: 'Team messages', icon: 'forum', count: 'unreadTeam', countLabel: 'unread' },
        ],
      },
      {
        label: 'People',
        items: [
          { href: '/my-contacts', label: 'CRM & Contacts', icon: 'contacts' },
          // ADR 0083: who looked at the listings this agent is named on.
          { href: '/my-listing-activity', label: 'Listing activity', icon: 'visibility' },
        ],
      },
      {
        label: 'Properties',
        items: [
          { href: '/my-properties', label: 'Properties', icon: 'location_city' },
          { href: '/listings', label: 'My Listings', icon: 'home_work' },
          { href: '/my-pipeline', label: 'Pipeline', icon: 'view_kanban' },
        ],
      },
      {
        label: 'Marketing',
        items: [
          { href: '/my-bulk-email', label: 'Bulk email', icon: 'forward_to_inbox' },
          { href: '/my-bulk-sms', label: 'Bulk SMS', icon: 'sms' },
          { href: '/my-social-posts', label: 'Social posts', icon: 'share' },
          { href: '/my-reviews', label: 'Reviews', icon: 'reviews' },
        ],
      },
      {
        label: 'Automation',
        items: [
          // ADR 0131: the chat that schedules with every skill, and its pages.
          { href: '/assistant?chat=automation', label: 'Automation Agent', icon: 'autorenew' },
          { href: '/my-automations', label: 'Automations', icon: 'event_repeat' },
          { href: '/my-control-centre', label: 'Control Centre', icon: 'monitoring' },
          { href: '/my-skills', label: 'Skills', icon: 'auto_awesome' },
        ],
      },
      {
        label: 'Knowledge & insights',
        items: [
          { href: '/my-knowledge', label: 'Knowledge base', icon: 'menu_book' },
          { href: '/my-projects', label: 'Projects', icon: 'folder_open' },
        ],
      },
      { label: 'Money', items: [{ href: '/my-commission', label: 'My commission', icon: 'account_balance' }] },
      { label: 'Settings', items: [{ href: '/my-integrations', label: 'Connectors', icon: 'hub' }, { href: '/my-data', label: 'My data', icon: 'download' }, SECURITY, SIGN_OUT] },
    ],
    openByDefault: 'Daily work',
    brandFallback: 'Agent desk',
    omniPlaceholder: 'Search your listings, contacts or suburbs...',
    ticker: false,
  },
  // The platform admin console (ADR 0049): its own lean shell (components/admin/admin-shell.tsx) reads this nav.
  admin: {
    home: '/platform',
    navLabel: 'Platform',
    // One group without a heading: eleven pages need no sections (ADR 0057).
    groups: [
      {
        items: [
          { href: '/platform', label: 'Overview', icon: 'monitoring' },
          { href: '/agencies', label: 'Agencies', icon: 'apartment' },
          { href: '/agents', label: 'Agents', icon: 'groups', sub: true },
          // ADR 0083: everybody in one list; Agents and Users keep their own detail pages.
          { href: '/people', label: 'People', icon: 'diversity_3' },
          { href: '/users', label: 'Users', icon: 'person_search' },
          { href: '/site-activity', label: 'Site activity', icon: 'travel_explore' },
          { href: '/emails', label: 'Emails', icon: 'mail' },
          // ADR 0086: what the platform's AI calls have cost.
          { href: '/ai-cost', label: 'AI cost', icon: 'payments' },
          // PLATFORM-PLAN 3.1: dead jobs and workflow events, with replay.
          { href: '/failed-work', label: 'Failed work', icon: 'error' },
          // Every admin page view (platform_view_log), across the platform.
          { href: '/access-log', label: 'Access log', icon: 'history' },
          // ADR 0128: reported reviews, and hiding one with a reason.
          { href: '/review-moderation', label: 'Reviews', icon: 'reviews' },
          SECURITY,
        ],
      },
    ],
    brandFallback: 'Platform admin',
    omniPlaceholder: 'Search agencies...',
    ticker: false,
  },
};
