/** ADR 0144: the Stitch workspaces' tabs, in the design's order. '' is Overview. */
export const AGENT_TABS = [
  { slug: '', label: 'Overview' },
  { slug: 'details', label: 'Personal & Professional Details' },
  { slug: 'listings', label: 'Assigned Listings' },
  { slug: 'leads', label: 'Leads & Opportunities' },
  { slug: 'crm', label: 'CRM & Contacts' },
  { slug: 'performance', label: 'Performance' },
  { slug: 'teams', label: 'Teams' },
  { slug: 'access', label: 'Access & Permissions' },
  { slug: 'activity', label: 'Activity & History' },
  { slug: 'documents', label: 'Documents & Compliance' },
] as const;

export const STAFF_TABS = [
  { slug: '', label: 'Overview' },
  { slug: 'details', label: 'Personal & Employment Details' },
  { slug: 'department', label: 'Department & Position' },
  { slug: 'responsibilities', label: 'Assigned Responsibilities' },
  { slug: 'teams', label: 'Teams' },
  { slug: 'access', label: 'Access & Permissions' },
  { slug: 'activity', label: 'Activity & History' },
  { slug: 'documents', label: 'Documents & Compliance' },
] as const;

export type WorkspaceKind = 'agent' | 'staff';
export const tabsFor = (k: WorkspaceKind) => (k === 'staff' ? STAFF_TABS : AGENT_TABS);
export const isTab = (k: WorkspaceKind, slug: string) => tabsFor(k).some((t) => t.slug === slug);
