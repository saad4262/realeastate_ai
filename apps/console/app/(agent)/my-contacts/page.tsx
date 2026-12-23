import {
  contactDirectoryStats,
  contactListQuerySchema,
  listContactAssignees,
  listContactTags,
  listContacts,
  type ContactAssignee,
  type ContactDirectoryStats,
  type ContactPage,
} from '@repo/core/contacts';
import { listMyFilters, type SavedFilter } from '@repo/core/template-email';
import { ContactDirectory } from '@/components/contacts/contact-directory';
import { getConsoleDb } from '../../../lib/db';
import { requireConsoleAccess } from '../../../lib/require-console-access';

/**
 * My contacts (ADR 0018). Which contacts are listed is decided in packages/core by
 * can() and its SQL twin — the agent's own, and the people they meet through their leads and listings.
 * Filters come from the URL; anything unrecognised is dropped, not refused.
 */
export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireConsoleAccess('agent');
  const raw = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const query = contactListQuerySchema.parse({
    q: first(raw.q),
    role: first(raw.role) || undefined,
    tag: first(raw.tag) || undefined,
    source: first(raw.source) || undefined,
    assigned: first(raw.assigned) || undefined,
    archived: first(raw.archived) || undefined,
    page: first(raw.page),
  });

  let page: ContactPage | null = null;
  let assignees: ContactAssignee[] = [];
  let tags: string[] = [];
  let stats: ContactDirectoryStats | null = null;
  let savedViews: SavedFilter[] = [];
  let loadError: string | null = null;
  try {
    [page, assignees, tags, stats, savedViews] = await Promise.all([
      listContacts(getConsoleDb(), session.actor, query),
      listContactAssignees(getConsoleDb(), session.actor),
      listContactTags(getConsoleDb(), session.actor),
      contactDirectoryStats(getConsoleDb(), session.actor),
      listMyFilters(getConsoleDb(), session.actor),
    ]);
  } catch (err) {
    loadError = err instanceof Error ? err.message : 'Failed to load contacts';
  }

  if (loadError || !page || !stats) {
    return (
      <p role="alert" style={{ padding: '1rem', color: 'var(--rose)' }}>
        {loadError}
      </p>
    );
  }

  return (
    <ContactDirectory
      page={page}
      query={query}
      view={first(raw.view) === 'grid' ? 'grid' : 'list'}
      stats={stats}
      savedViews={savedViews}
      basePath="/my-contacts"
      title="CRM & Contacts"
      subtitle="People assigned to you, and anyone who enquired through a listing or lead of yours."
      assignees={assignees}
      tags={tags}
    />
  );
}
