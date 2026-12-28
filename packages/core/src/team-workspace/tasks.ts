import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { listing, membership, memberTask, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';

/**
 * ADR 0144: responsibilities given to a member (staff "Assigned Responsibilities", "Create task from chat"). The
 * agency's owners and admins give and manage them (team:manage), to anyone in the agency.
 */
export const TASK_STATUSES = ['open', 'in_progress', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  done: 'Done',
  cancelled: 'Cancelled',
};

export const memberTaskInputSchema = z
  .object({
    assignedTo: z.string().uuid('Choose who it is for'),
    title: z.string().trim().min(2, 'Say what needs doing').max(200),
    category: z
      .string()
      .trim()
      .max(40)
      .optional()
      .transform((s) => s || null),
    listingId: z.string().uuid().nullable().optional(),
    aboutUserId: z.string().uuid().nullable().optional(),
    /** ISO date-time or YYYY-MM-DD. */
    dueAt: z
      .string()
      .trim()
      .optional()
      .transform((s) => (s ? s : null))
      .refine((s) => s === null || !Number.isNaN(Date.parse(s)), 'Due must be a date'),
    teamThreadId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type MemberTaskInput = z.input<typeof memberTaskInputSchema>;

export class MemberTaskError extends Error {
  constructor(
    readonly code: 'forbidden' | 'invalid' | 'not_found',
    message: string,
  ) {
    super(message);
  }
}

function gate(actor: Actor): string {
  const a = actor.agencyId;
  if (!a || !can(actor, 'team:manage', { type: 'team', agencyId: a }))
    throw new MemberTaskError('forbidden', 'Only an owner or admin can give out tasks');
  return a;
}

export type MemberTaskRow = {
  id: string;
  title: string;
  category: string | null;
  status: TaskStatus;
  dueAt: string | null;
  listing: { id: string; label: string } | null;
  about: { userId: string; name: string } | null;
  createdAt: string;
};

/** A member's tasks, open first then by due date. One statement. */
export async function listMemberTasks(
  db: DbOrTx,
  actor: Actor,
  userId: string,
): Promise<MemberTaskRow[]> {
  const a = gate(actor);
  const rows = await db.execute<Record<string, unknown>>(sql`
    select t.id, t.title, t.category, t.status, t.due_at, t.created_at, t.listing_id, t.about_user_id,
      coalesce(p.formatted_address, concat_ws(' ', p.street_number, p.street, p.suburb)) as listing_label,
      coalesce(aap.display_name, au.name) as about_name
    from member_task t
    left join listing l on l.id = t.listing_id
    left join property p on p.id = l.property_id
    left join "user" au on au.id = t.about_user_id
    left join agent_profile aap on aap.user_id = t.about_user_id
    where t.agency_id = ${a} and t.assigned_to = ${userId}
    order by (t.status in ('done', 'cancelled')), t.due_at asc nulls last, t.created_at desc
    limit 200`);
  return [...rows].map((r) => ({
    id: r.id as string,
    title: r.title as string,
    category: (r.category as string) ?? null,
    status: r.status as TaskStatus,
    dueAt: r.due_at ? new Date(r.due_at as string).toISOString() : null,
    listing: r.listing_id
      ? { id: r.listing_id as string, label: (r.listing_label as string) || 'A listing' }
      : null,
    about: r.about_user_id
      ? { userId: r.about_user_id as string, name: (r.about_name as string) || 'A colleague' }
      : null,
    createdAt: new Date(r.created_at as string).toISOString(),
  }));
}

/** Give a task to someone in the agency. Its listing and "about" person must be the agency's too. */
export async function createMemberTask(
  db: Db,
  actor: Actor,
  raw: unknown,
): Promise<{ id: string }> {
  const a = gate(actor);
  const parsed = memberTaskInputSchema.safeParse(raw);
  if (!parsed.success)
    throw new MemberTaskError(
      'invalid',
      parsed.error.issues[0]?.message ?? 'That task is not valid',
    );
  const t = parsed.data;
  const inAgency = async (userId: string) =>
    (
      await db
        .select({ id: membership.id })
        .from(membership)
        .where(
          and(
            eq(membership.agencyId, a),
            eq(membership.userId, userId),
            isNull(membership.removedAt),
          ),
        )
        .limit(1)
    ).length > 0;
  if (!(await inAgency(t.assignedTo)))
    throw new MemberTaskError('invalid', 'Choose someone in the agency');
  if (t.aboutUserId && !(await inAgency(t.aboutUserId)))
    throw new MemberTaskError('invalid', 'Choose someone in the agency');
  if (t.listingId) {
    const [l] = await db
      .select({ id: listing.id })
      .from(listing)
      .where(and(eq(listing.id, t.listingId), eq(listing.agencyId, a)))
      .limit(1);
    if (!l) throw new MemberTaskError('invalid', 'Choose one of the agency’s listings');
  }
  const [row] = await db
    .insert(memberTask)
    .values({
      agencyId: a,
      assignedTo: t.assignedTo,
      title: t.title,
      category: t.category,
      listingId: t.listingId ?? null,
      aboutUserId: t.aboutUserId ?? null,
      dueAt: t.dueAt ? new Date(t.dueAt) : null,
      createdBy: actor.userId,
      teamThreadId: t.teamThreadId ?? null,
    })
    .returning({ id: memberTask.id });
  return { id: row!.id };
}

/** Move a task along (open → in progress → done, or cancel). Only the agency's own tasks. */
export async function setMemberTaskStatus(
  db: Db,
  actor: Actor,
  taskId: string,
  status: unknown,
): Promise<void> {
  const a = gate(actor);
  const s = z.enum(TASK_STATUSES).safeParse(status);
  if (!s.success || !/^[0-9a-f-]{36}$/i.test(taskId))
    throw new MemberTaskError('invalid', 'That is not a task status');
  const done = await db
    .update(memberTask)
    .set({ status: s.data, updatedAt: sql`now()` })
    .where(and(eq(memberTask.id, taskId), eq(memberTask.agencyId, a)))
    .returning({ id: memberTask.id });
  if (!done.length) throw new MemberTaskError('not_found', 'That task is not in this agency');
}

/** The agency's listings still on the market, as "address (AL-00248)" labels for a task's listing picker. One statement. */
export async function listListingLabels(
  db: DbOrTx,
  actor: Actor,
): Promise<{ id: string; label: string }[]> {
  const a = gate(actor);
  const rows = await db.execute<{ id: string; label: string }>(sql`
    select l.id, concat_ws(' ', coalesce(p.formatted_address, concat_ws(' ', p.street_number, p.street, p.suburb)),
      case when l.listing_number is not null then '(AL-' || lpad(l.listing_number::text, 5, '0') || ')' end) as label
    from listing l join property p on p.id = l.property_id
    where l.agency_id = ${a} and l.status not in ('sold', 'withdrawn')
    order by l.updated_at desc limit 300`);
  return [...rows].map((r) => ({ id: r.id, label: r.label }));
}
