import type { MembershipRole } from '../permissions';

/**
 * ADR 0139: agent or staff, and the roles each may hold — plain values, no zod, so the console's forms can import them
 * without the schema library (ARCHITECTURE.md § 11). The schemas in invite-schema.ts are built from these.
 */
export const MEMBER_KINDS = ['agent', 'staff'] as const;
export type MemberKind = (typeof MEMBER_KINDS)[number];

/** Every role but owner: nobody is invited or edited into owning an agency. */
export const ASSIGNABLE_ROLES = ['agent', 'property_manager', 'assistant', 'admin', 'read_only'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/** ADR 0139 Q1 (the user, 2026-12-27): the roles each kind may hold. Admin last: a list's first is never a promotion. */
export const ROLES_FOR_KIND: Record<MemberKind, readonly AssignableRole[]> = {
  agent: ['agent', 'property_manager', 'assistant', 'admin'],
  staff: ['assistant', 'read_only', 'admin'],
};

/** The role a kind starts at when none is chosen, or when switching kind drops the old one: never admin. */
export const DEFAULT_ROLE: Record<MemberKind, AssignableRole> = { agent: 'agent', staff: 'assistant' };

export function roleFitsKind(kind: MemberKind, role: MembershipRole): boolean {
  return (ROLES_FOR_KIND[kind] as readonly MembershipRole[]).includes(role);
}

/** The two kinds, as the Team page names them. */
export const MEMBER_KIND_LABELS: Record<MemberKind, string> = { agent: 'Agent', staff: 'Staff' };

/** Roles as the Team page names them (owner is never chosen here). */
export const ROLE_LABELS: Record<AssignableRole, string> = {
  agent: 'Sales agent',
  property_manager: 'Property manager',
  assistant: 'Assistant',
  admin: 'Admin',
  read_only: 'Read-only',
};
