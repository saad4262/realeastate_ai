import { can, type Action, type Actor, type MembershipRole, type Resource } from '../permissions';

/**
 * ADR 0144, Roles & Permissions: the Stitch matrix (modules × View, Create, Edit, Delete, Approve, Export, plus data
 * scope), each cell ASKED of `can()` for the role, so the screen cannot say something the server does not do. Pure.
 */
export const MATRIX_COLUMNS = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const;
export type MatrixColumn = (typeof MATRIX_COLUMNS)[number];
/** All = anyone's in the agency · Own/Assigned = only theirs · Yes = may (not a per-record question) · No · — = no such action. */
export type MatrixCell = 'All' | 'Own' | 'Assigned' | 'Yes' | 'No' | '—';

type ModuleDef = { key: string; label: string; type: string; mine: 'Own' | 'Assigned' } & Partial<
  Record<MatrixColumn, Action>
>;

const MODULES: ModuleDef[] = [
  {
    key: 'listings',
    label: 'Property Listings',
    type: 'listing',
    mine: 'Own',
    view: 'listing:read',
    create: 'listing:create',
    edit: 'listing:edit',
    delete: 'listing:delete',
    approve: 'listing:publish',
    export: 'data:export',
  },
  {
    key: 'leads',
    label: 'Leads & Opportunities',
    type: 'lead',
    mine: 'Assigned',
    view: 'lead:read',
    create: 'lead:create',
    edit: 'lead:update',
    approve: 'lead:assign',
  },
  {
    key: 'contacts',
    label: 'CRM & Contacts',
    type: 'contact',
    mine: 'Assigned',
    view: 'contact:read',
    create: 'contact:create',
    edit: 'contact:update',
    delete: 'contact:archive',
    approve: 'contact:merge',
    export: 'data:export',
  },
  {
    key: 'offers',
    label: 'Offers & Transactions',
    type: 'lead',
    mine: 'Assigned',
    view: 'lead:read_offer',
    edit: 'lead:update',
    approve: 'listing:sell',
  },
  {
    key: 'campaigns',
    label: 'Campaigns & Social',
    type: 'social_post',
    mine: 'Own',
    view: 'social_post:read',
    create: 'social_post:create',
    edit: 'social_post:manage',
    delete: 'social_post:manage',
    approve: 'social:manage',
  },
  {
    key: 'finance',
    label: 'Finance & Commission',
    type: 'agency',
    mine: 'Own',
    view: 'report:read_agency',
    edit: 'deal:commission',
    approve: 'agency:billing',
  },
  {
    key: 'automation',
    label: 'AI Agents & Automation',
    type: 'workflow',
    mine: 'Own',
    view: 'workflow:read',
    create: 'workflow:create',
    edit: 'workflow:manage',
    delete: 'workflow:manage',
    approve: 'proposed_action:decide',
  },
  {
    key: 'team',
    label: 'Agency Users, Staff & Teams',
    type: 'team',
    mine: 'Own',
    view: 'team:manage',
    create: 'team:manage',
    edit: 'team:manage',
    delete: 'team:manage',
    approve: 'team:remove_owner',
  },
  {
    key: 'settings',
    label: 'Agency Settings & Billing',
    type: 'agency',
    mine: 'Own',
    view: 'agency:billing',
    edit: 'agency:profile',
    approve: 'billing:manage',
  },
];

const AGENCY = 'agency-probe';
const ME = 'user-probe';

/** One cell: may they do it to someone else's record (All), only to theirs (Own/Assigned), or at all (Yes)? */
function cell(role: MembershipRole, m: ModuleDef, action: Action | undefined): MatrixCell {
  if (!action) return '—';
  const actor: Actor = {
    userId: ME,
    agencyId: AGENCY,
    membershipRole: role,
    listingAgentOf: ['listing-mine'],
  };
  const base: Resource = { type: m.type, agencyId: AGENCY };
  const others: Resource = {
    ...base,
    id: 'record-other',
    ownerId: 'someone-else',
    listingId: 'listing-other',
  };
  const mine: Resource = {
    ...base,
    id: m.type === 'listing' ? 'listing-mine' : 'record-mine',
    ownerId: ME,
    listingId: 'listing-mine',
    leadAssigneeIds: [ME],
    listingAgentIds: [ME],
  };
  if (can(actor, action, m.type === 'listing' ? { ...others, id: 'listing-other' } : others))
    return 'All';
  if (can(actor, action, mine)) return m.mine;
  return can(actor, action, base) ? 'Yes' : 'No';
}

export type MatrixRow = {
  key: string;
  label: string;
  cells: Record<MatrixColumn, MatrixCell>;
  scope: string;
};

/** The whole matrix for one role. Scope is read from the View cell. */
export function roleMatrix(role: MembershipRole): MatrixRow[] {
  return MODULES.map((m) => {
    const cells = Object.fromEntries(MATRIX_COLUMNS.map((c) => [c, cell(role, m, m[c])])) as Record<
      MatrixColumn,
      MatrixCell
    >;
    const v = cells.view;
    const scope =
      v === 'All' || v === 'Yes'
        ? 'All agency records'
        : v === 'Assigned'
          ? 'Assigned records'
          : v === 'Own'
            ? 'Own records'
            : 'Hidden';
    return { key: m.key, label: m.label, cells, scope };
  });
}

/** What the role cards say about each role. Words only; who holds it is counted from the roster. */
export const ROLE_SUMMARY: Record<MembershipRole, string> = {
  owner: 'Full agency control, billing and owners',
  admin: 'Delegated administration of the whole agency',
  agent: 'Their listings, assigned leads and contacts',
  property_manager: 'Rentals and tenancies they are given',
  assistant: 'Helps the team; works what they are given',
  read_only: 'Looks at everything, changes nothing',
};
