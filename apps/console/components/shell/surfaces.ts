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
  /** Kept out of the sidebar for now (the user, 2026-12-25); its pages and the help guide still know it. Drop the flag to bring it back. */
  hidden?: true;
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
          // ADR 0135: every channel's conversations in one place, answered from there — the inbox, texts and social inbox moved in.
          { href: '/communication', label: 'Communication Centre', icon: 'forum', count: 'unreadMail', countLabel: 'unread' },
          { href: '/leads', label: 'Leads & Opportunities', icon: 'filter_alt', count: 'newOffers' },
          { href: '/overview', label: 'New Task', icon: 'edit_square' },
          // ADR 0131: the chat that schedules with every skill, and its pages.
          { href: '/overview?chat=automation', label: 'Automation Agent', icon: 'autorenew' },
          { href: '/customers', label: 'CRM & Contacts', icon: 'contacts' },
          // ADR 0132: every skill as its own AI agent; the hearted ones follow as "My Agents".
          { href: '/ai-agents', label: 'AI Agents', icon: 'smart_toy', myAgents: true },
          { href: '/live-listings', label: 'Listings', icon: 'real_estate_agent' },
          // ADR 0065: every address the agency has a record of, with everything on it.
          { href: '/properties', label: 'Properties', icon: 'location_city' },
          { href: '/team', label: 'Agents & Team', icon: 'groups' },
        ],
      },
      {
        label: 'Daily work',
        hidden: true,
        items: [
          { href: '/missed-calls', label: 'Missed calls', icon: 'phone_missed' },
          { href: '/calendar', label: 'Calendar', icon: 'calendar_today' },
          { href: '/messages', label: 'Team messages', icon: 'forum', count: 'unreadTeam', countLabel: 'unread' },
        ],
      },
      {
        label: 'People',
        hidden: true,
        items: [
          // ADR 0083: who looked at the agency's own listings.
          { href: '/listing-activity', label: 'Listing activity', icon: 'visibility' },
        ],
      },
      {
        label: 'Properties',
        hidden: true,
        items: [
          // ADR 0063: every sale from appraisal to settlement.
          { href: '/pipeline', label: 'Pipeline', icon: 'view_kanban' },
        ],
      },
      {
        label: 'Marketing',
        hidden: true,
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
        hidden: true,
        items: [
          { href: '/automations', label: 'Automations', icon: 'event_repeat' },
          { href: '/control-centre', label: 'Control Centre', icon: 'monitoring' },
          { href: '/skills', label: 'Skills', icon: 'auto_awesome' },
        ],
      },
      {
        label: 'Knowledge & insights',
        hidden: true,
        items: [
          { href: '/knowledge', label: 'Knowledge base', icon: 'menu_book' },
          { href: '/projects', label: 'Projects', icon: 'folder_open' },
          // Not /site-activity: that is the admin console's, and the agency host sends it home.
          { href: '/insights', label: 'Insights', icon: 'analytics' },
        ],
      },
      // ADR 0064: commission earned and expected; trust accounting stays in the agency's trust software.
      { label: 'Money', hidden: true, items: [{ href: '/finance', label: 'Finance', icon: 'account_balance' }] },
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
      // ADR 0130: the agent's own Live Hub — their cards, recommendations, dashboards and AI workforce.
      {
        items: [
          { href: '/my-live-hub', label: 'Live Hub', icon: 'sensors' },
          { href: '/my-communication', label: 'Communication Centre', icon: 'forum', count: 'unreadMail', countLabel: 'unread' },
          { href: '/my-leads', label: 'Leads & Opportunities', icon: 'person_search' },
          { href: '/assistant', label: 'New Task', icon: 'edit_square' },
          // ADR 0131: the chat that schedules with every skill, and its pages.
          { href: '/assistant?chat=automation', label: 'Automation Agent', icon: 'autorenew' },
          { href: '/my-contacts', label: 'CRM & Contacts', icon: 'contacts' },
          { href: '/my-ai-agents', label: 'AI Agents', icon: 'smart_toy', myAgents: true },
          { href: '/listings', label: 'Listings', icon: 'home_work' },
          { href: '/my-properties', label: 'Properties', icon: 'location_city' },
        ],
      },
      {
        label: 'Daily work',
        hidden: true,
        items: [
          { href: '/my-missed-calls', label: 'Missed calls', icon: 'phone_missed' },
          { href: '/my-calendar', label: 'Calendar', icon: 'event' },
          { href: '/my-messages', label: 'Team messages', icon: 'forum', count: 'unreadTeam', countLabel: 'unread' },
        ],
      },
      {
        label: 'People',
        hidden: true,
        items: [
          // ADR 0083: who looked at the listings this agent is named on.
          { href: '/my-listing-activity', label: 'Listing activity', icon: 'visibility' },
        ],
      },
      {
        label: 'Properties',
        hidden: true,
        items: [
          { href: '/my-pipeline', label: 'Pipeline', icon: 'view_kanban' },
        ],
      },
      {
        label: 'Marketing',
        hidden: true,
        items: [
          { href: '/my-bulk-email', label: 'Bulk email', icon: 'forward_to_inbox' },
          { href: '/my-bulk-sms', label: 'Bulk SMS', icon: 'sms' },
          { href: '/my-social-posts', label: 'Social posts', icon: 'share' },
          { href: '/my-reviews', label: 'Reviews', icon: 'reviews' },
        ],
      },
      {
        label: 'Automation',
        hidden: true,
        items: [
          { href: '/my-automations', label: 'Automations', icon: 'event_repeat' },
          { href: '/my-control-centre', label: 'Control Centre', icon: 'monitoring' },
          { href: '/my-skills', label: 'Skills', icon: 'auto_awesome' },
        ],
      },
      {
        label: 'Knowledge & insights',
        hidden: true,
        items: [
          { href: '/my-knowledge', label: 'Knowledge base', icon: 'menu_book' },
          { href: '/my-projects', label: 'Projects', icon: 'folder_open' },
        ],
      },
      { label: 'Money', hidden: true, items: [{ href: '/my-commission', label: 'My commission', icon: 'account_balance' }] },
      { label: 'Settings', items: [{ href: '/my-profile', label: 'My profile', icon: 'badge' }, { href: '/my-integrations', label: 'Connectors', icon: 'hub' }, { href: '/my-data', label: 'My data', icon: 'download' }, SECURITY, SIGN_OUT] },
    ],
    openByDefault: 'Daily work',
    brandFallback: 'Agent desk',
    omniPlaceholder: 'Search your listings, contacts or suburbs...',
    ticker: false,
  },
  // The platform admin console (ADR 0049), in the client's Stitch "Admin OS" groups (ADR 0146): its own shell
  // (components/admin/admin-shell.tsx) reads this nav. A `#`/`?` href is a shortcut into a page and never lights up.
  admin: {
    home: '/platform',
    navLabel: 'Admin primary navigation',
    groups: [
      {
        label: 'Overview',
        items: [
          { href: '/platform', label: 'Dashboard', icon: 'dashboard' },
          { href: '/platform#live-activity', label: 'Live Platform Activity', icon: 'sensors' },
        ],
      },
      {
        label: 'Business Accounts',
        items: [
          { href: '/agencies', label: 'Agencies', icon: 'corporate_fare' },
          { href: '/agents', label: 'Agency Agents & Staff', icon: 'badge' },
          // ADR 0083: everybody in one list.
          { href: '/people', label: 'People', icon: 'diversity_3' },
        ],
      },
      {
        label: 'Property Search Audience',
        items: [
          { href: '/users', label: 'Property Search Users', icon: 'person_search' },
          { href: '/users/visitors', label: 'Visitor Intelligence', icon: 'visibility' },
          { href: '/users?view=saved', label: 'Property Interests', icon: 'favorite_border' },
          { href: '/site-activity', label: 'Audience Segments', icon: 'workspaces' },
          // The platform's own emails to users and agencies: its audiences.
          { href: '/emails', label: 'Marketing Audiences', icon: 'campaign' },
        ],
      },
      {
        label: 'Business & Analytics',
        items: [
          { href: '/agencies#participation', label: 'Enquiries & Conversions', icon: 'swap_horiz' },
          { href: '/site-activity#trend', label: 'Property Search Analytics', icon: 'analytics' },
          { href: '/platform/subscriptions', label: 'Subscriptions & Revenue', icon: 'payments' },
        ],
      },
      {
        label: 'Platform Management',
        items: [
          // ADR 0086: what the platform's AI calls have cost.
          { href: '/ai-cost', label: 'AI & Recommendations', icon: 'auto_awesome' },
          { href: '/platform/privacy', label: 'Privacy & Consent', icon: 'verified_user' },
          // Every admin page view (platform_view_log), across the platform.
          { href: '/access-log', label: 'Security & Audit Logs', icon: 'admin_panel_settings' },
          // PLATFORM-PLAN 3.1: dead jobs and workflow events, with replay.
          { href: '/failed-work', label: 'Failed Work', icon: 'error' },
          // ADR 0128: reported reviews, and hiding one with a reason.
          { href: '/review-moderation', label: 'Review Moderation', icon: 'reviews' },
          // ADR 0147: the three ads beside /search and /sold results.
          { href: '/site-ads', label: 'Site Ads', icon: 'ad_units' },
          { href: '/platform/integrations', label: 'Integrations', icon: 'hub' },
          { ...SECURITY, label: 'Settings', icon: 'tune' },
        ],
      },
    ],
    brandFallback: 'Platform admin',
    omniPlaceholder: 'Search agencies...',
    ticker: false,
  },
};
