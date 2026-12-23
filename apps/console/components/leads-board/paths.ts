import type { BoardHome } from '@repo/core/leads';

/** Leads board and workspace routes (ADR 0134), one set per console. */
export type LeadsSurface = 'agency' | 'agent';

export const WORKSPACE_TABS = [
  { key: 'overview', label: 'Overview', icon: 'dashboard' },
  { key: 'personal', label: 'Personal Information', icon: 'person' },
  { key: 'requirements', label: 'Requirements & Qualification', icon: 'checklist' },
  { key: 'communication', label: 'Communication', icon: 'forum' },
  { key: 'properties', label: 'Properties & Matching', icon: 'home_work' },
  { key: 'journey', label: 'Automated Lead Journey', icon: 'route' },
  { key: 'tasks', label: 'Tasks & Activities', icon: 'task_alt' },
  { key: 'notes', label: 'Notes & Documents', icon: 'folder_open' },
] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number]['key'];

export function parseWorkspaceTab(raw: string | undefined): WorkspaceTab | null {
  return WORKSPACE_TABS.find((t) => t.key === raw)?.key ?? null;
}

export function surfacePaths(surface: LeadsSurface) {
  const agency = surface === 'agency';
  return {
    board: agency ? '/leads' : '/my-leads',
    inbox: agency ? '/inbox' : '/my-inbox',
    contacts: agency ? '/customers' : '/my-contacts',
    calendar: agency ? '/calendar' : '/my-calendar',
    calls: agency ? '/missed-calls' : '/my-missed-calls',
    properties: agency ? '/properties' : '/my-properties',
    automations: agency ? '/automations' : '/my-automations',
    newContact: agency ? '/customers/new' : '/my-contacts/new',
    integrations: agency ? '/settings/integrations' : '/my-integrations',
  };
}

export function tabPath(board: string, contactId: string, tab: WorkspaceTab): string {
  return tab === 'overview' ? `${board}/${contactId}` : `${board}/${contactId}/${tab}`;
}

/** Where a row without a contact opens: the screen it already lives on. */
export function homeHref(home: BoardHome, surface: LeadsSurface): string {
  const p = surfacePaths(surface);
  switch (home.type) {
    case 'thread':
      return `${p.inbox}?thread=${home.id}`;
    case 'texts':
      return `${p.inbox}/texts?${new URLSearchParams({ n: home.phoneNumberId, with: home.counterpart })}`;
    case 'call':
      return `${p.calls}?call=${home.id}`;
    case 'appointment':
      return p.calendar;
    case 'social':
      return '/social';
    case 'lead':
      return p.inbox;
  }
}
