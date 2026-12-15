import type { IconName } from '../components/icons';

/** The account page's tiles: every page under /account (and Opportunities), grouped, so a buyer can find a setting. */
export type AccountNavItem = { href: string; label: string; icon: IconName; blurb: string };
export type AccountNavGroup = { title: string; items: AccountNavItem[] };

export const ACCOUNT_NAV: readonly AccountNavGroup[] = [
  {
    title: 'Your homes',
    items: [
      { href: '/account/shortlist', label: 'Favourites', icon: 'heart', blurb: 'Homes you saved, with your notes.' },
      { href: '/account/watching', label: 'Watching', icon: 'eye', blurb: 'Addresses you follow, and what changed.' },
      { href: '/account/inspections', label: 'Inspection notes', icon: 'doc', blurb: 'Checklist, notes and photos from open homes.' },
      { href: '/account/for-you', label: 'For you', icon: 'home', blurb: 'Homes that fit what you look for.' },
      { href: '/opportunities?mine=1', label: 'Opportunities', icon: 'bolt', blurb: 'Price reductions and long campaigns.' },
    ],
  },
  {
    title: 'Scheduled tasks',
    items: [
      { href: '/account/tasks', label: 'Scheduled tasks', icon: 'calendar', blurb: 'Research once or on a schedule.' },
      { href: '/account/automations', label: 'Automations', icon: 'bell', blurb: 'Saved-search emails and home-change rules.' },
    ],
  },
  {
    title: 'Your AI',
    items: [
      { href: '/account/skills', label: 'Agents', icon: 'sparkle', blurb: 'Chat with each agent, or turn it on or off.' },
      { href: '/account/profile', label: 'Personal Property AI', icon: 'user', blurb: 'What the guide learnt you like: see or change it.' },
    ],
  },
  {
    title: 'Messages',
    items: [
      { href: '/account/messages', label: 'Messages', icon: 'mail', blurb: 'Your enquiries and agencies\' replies.' },
      { href: '/account/meetings', label: 'Meetings and notifications', icon: 'phone', blurb: 'Meeting invites, with a Join button.' },
    ],
  },
];
