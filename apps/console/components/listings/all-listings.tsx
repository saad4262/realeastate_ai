import Link from 'next/link';
import { can } from '@repo/core/permissions';
import {
  CONSOLE_PAGE_SIZE,
  consolePage,
  listListingBook,
  PAGE_GAP,
  pageWindow,
  parseBookTab,
  type BookTab,
  type ListingBook,
} from '@repo/core/listings';
import { mediaUrl } from '@repo/core/media/url';
import { matchingBuyerCounts } from '@repo/core/buyer-matching';
import { hubFontVars } from '@/components/live-hub/fonts';
import { ExportLink } from '@/components/exports/export-link';
import { getConsoleDb } from '../../lib/db';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { BookFilters } from './book-filters';
import { BookTable, type BookRow } from './book-table';
import { Icon, N, PageHead, ViewsBar } from './stitch-ui';
import s from './stitch.module.css';

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/** The segments, in the design's order. Drafts, approval and withdrawn appear once there are some (or one is open). */
const SEGMENTS: { tab: BookTab; label: string; always?: boolean }[] = [
  { tab: 'all', label: 'All listings', always: true },
  { tab: 'active', label: 'Active', always: true },
  { tab: 'sale', label: 'For Sale', always: true },
  { tab: 'land', label: 'Land', always: true },
  { tab: 'rent', label: 'For Lease', always: true },
  { tab: 'under_offer', label: 'Under Offer', always: true },
  { tab: 'sold', label: 'Sold', always: true },
  { tab: 'draft', label: 'Drafts' },
  { tab: 'pending', label: 'Awaiting approval' },
  { tab: 'withdrawn', label: 'Withdrawn' },
];

/**
 * All Listings (Stitch, docs/mocks/listings/all-listings.html): the whole book — or the agent's own — searchable and
 * filterable through the URL, so Back works and a filtered view can be sent to someone. One read (listListingBook)
 * carries the page, every segment's count, the filter options and each row's views, enquiries and offers.
 */
export async function AllListingsPage({ surface, searchParams }: { surface: 'agency' | 'agent'; searchParams: Params }) {
  const session = await requireConsoleAccess(surface);
  const base = surface === 'agency' ? '/live-listings' : '/listings';
  const tab = parseBookTab(searchParams.tab);
  const q = one(searchParams.q);
  const type = one(searchParams.type);
  const agent = surface === 'agency' ? one(searchParams.agent) : undefined;
  const view = one(searchParams.view) === 'grid' ? 'grid' : 'list';
  const page = consolePage(searchParams.page);
  const db = getConsoleDb();

  let book: ListingBook;
  try {
    book = await listListingBook(db, session.actor, { mine: surface === 'agent', tab, q, type, agentId: agent, limit: CONSOLE_PAGE_SIZE, offset: (page - 1) * CONSOLE_PAGE_SIZE });
  } catch (err) {
    return (
      <p role="alert" style={{ padding: '1rem', color: 'var(--rose)' }}>
        {err instanceof Error ? err.message : 'Failed to load listings'}
      </p>
    );
  }

  // ADR 0060: buyers whose brief fits each listing on this page — one statement for the page, never one per row.
  const buyerCounts = await matchingBuyerCounts(db, session.actor, book.rows.map((r) => r.id)).catch((err: unknown) => {
    console.error('[listings] buyer counts unavailable', err instanceof Error ? err.message : err);
    return undefined;
  });
  // Decided by can(), never by reading the role here (non-negotiable #2). The server asks again on every action.
  const canDelete = can(session.actor, 'listing:delete', { type: 'listing', agencyId: session.actor.agencyId });
  const mayPublish = can(session.actor, 'listing:publish', { type: 'listing', agencyId: session.actor.agencyId });

  const href = (over: Partial<{ tab: BookTab; page: number; view: string }>) => {
    const p = new URLSearchParams();
    const t = over.tab ?? tab;
    if (t !== 'all') p.set('tab', t);
    if (q) p.set('q', q);
    if (type) p.set('type', type);
    if (agent) p.set('agent', agent);
    const v = over.view ?? view;
    if (v === 'grid') p.set('view', 'grid');
    const pg = over.page ?? (over.tab ? 1 : page);
    if (pg > 1) p.set('page', String(pg));
    const qs = p.toString();
    return `${base}/all${qs ? `?${qs}` : ''}`;
  };
  const pages = Math.max(1, Math.ceil(book.matching / CONSOLE_PAGE_SIZE));
  const from = book.matching ? (page - 1) * CONSOLE_PAGE_SIZE + 1 : 0;
  const to = Math.min(page * CONSOLE_PAGE_SIZE, book.matching);
  const rows: BookRow[] = book.rows.map((r) => ({
    ...r,
    photoUrl: mediaUrl(r.photoKey),
    createdAt: r.createdAt.toISOString(),
    soldDate: r.soldDate?.toISOString() ?? null,
    publishedAt: r.publishedAt?.toISOString() ?? null,
  }));
  const filtered = Boolean(q || type || agent);
  // The same segment and view, with no search or filter.
  const clearHref = () => {
    const p = new URLSearchParams();
    if (tab !== 'all') p.set('tab', tab);
    if (view === 'grid') p.set('view', 'grid');
    const qs = p.toString();
    return `${base}/all${qs ? `?${qs}` : ''}`;
  };

  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`}>
      <ViewsBar base={base} on="all" chip={<span className={s.statusChip}>{N.format(book.tabs.active)} Live {book.tabs.active === 1 ? 'Listing' : 'Listings'}</span>} />
      <div className={s.page}>
        <PageHead
          icon="format_list_bulleted"
          title={surface === 'agency' ? 'All Listings' : 'All My Listings'}
          sub={
            surface === 'agency'
              ? 'Search, filter, and manage every sale, lease, land and sold property across your agency.'
              : 'Every listing you are named on. Submit a draft for approval and an owner or admin publishes it.'
          }
        >
          {/* ADR 0104: every listing in this member's scope, in the import's own columns. */}
          <ExportLink href="/api/exports/listings" className={s.btn}>
            <Icon name="download" size={17} />
            <span>Export CSV</span>
          </ExportLink>
          <Link href={`${base}/import`} className={s.btn} prefetch={false}>
            <Icon name="cloud_upload" size={17} />
            <span>Import Listings</span>
          </Link>
          <Link href={`${base}/new`} className={s.btnBlue}>
            <Icon name="add" size={17} />
            <span>Add Listing</span>
          </Link>
        </PageHead>

        <nav aria-label="Listing segments" className={s.segs}>
          {SEGMENTS.filter((g) => g.always || book.tabs[g.tab] > 0 || tab === g.tab).map((g) => (
            <Link key={g.tab} href={href({ tab: g.tab })} className={`${s.seg} ${tab === g.tab ? s.segOn : ''}`} aria-current={tab === g.tab ? 'page' : undefined}>
              {g.label} ({N.format(book.tabs[g.tab])})
            </Link>
          ))}
        </nav>

        <BookFilters
          key={[tab, q, type, agent, view].join('|')}
          action={`${base}/all`}
          tab={tab}
          q={q ?? ''}
          type={type ?? ''}
          agent={agent ?? ''}
          view={view}
          types={book.types}
          agents={surface === 'agency' ? book.agents : null}
          listHref={href({ view: 'list' })}
          gridHref={href({ view: 'grid' })}
          {...(filtered ? { clearHref: clearHref() } : {})}
        />

        <BookTable
          rows={rows}
          view={view}
          base={base}
          canDelete={canDelete}
          mayPublish={mayPublish}
          pending={book.tabs.pending}
          showViews={book.showViews}
          showLeads={book.showLeads}
          buyerCounts={buyerCounts}
          empty={
            filtered
              ? { title: 'No listings match', text: 'Try another search, or clear the filters.' }
              : tab !== 'all'
                ? { title: 'Nothing here yet', text: 'Listings in this segment show here.' }
                : {
                    title: 'No listings yet',
                    text: surface === 'agency'
                      ? 'Add your first listing — it saves as a draft, so nothing goes public by accident.'
                      : 'Add a listing and you are recorded as its lead agent.',
                  }
          }
        />

        <footer className={s.foot}>
          <p className={s.countLabel}>
            {book.matching ? `Showing ${N.format(from)}–${N.format(to)} of ${N.format(book.matching)} listings` : 'No listings to show'}
          </p>
          {pages > 1 ? (
            <nav aria-label="Pagination" className={s.pager}>
              <Link href={href({ page: page - 1 })} className={`${s.pg} ${page <= 1 ? s.pgOff : ''}`} aria-label="Previous page" rel="prev">
                <Icon name="chevron_left" size={16} />
              </Link>
              {pageWindow(page, pages).map((n, i) =>
                n === PAGE_GAP ? (
                  <span key={`gap-${i}`} className={s.pgGap}>…</span>
                ) : (
                  <Link key={n} href={href({ page: n })} className={`${s.pg} ${n === page ? s.pgOn : ''}`} aria-current={n === page ? 'page' : undefined}>
                    {n}
                  </Link>
                ),
              )}
              <Link href={href({ page: page + 1 })} className={`${s.pg} ${page >= pages ? s.pgOff : ''}`} aria-label="Next page" rel="next">
                <Icon name="chevron_right" size={16} />
              </Link>
            </nav>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
