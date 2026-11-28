'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';
import type { ListingCounts, ListingRow, ListingStatus } from '@repo/core/listings';
import { approveListingsAction, deleteListingAction, setListingStatusAction } from '@/lib/listing-actions';
import { useToast } from '@/components/toast';
import { MarkSoldDialog, type SoldDraft } from './mark-sold-dialog';
import styles from './listing-table.module.css';
import { ExportLink } from './exports/export-link';

/** Dates do not survive the server/client boundary, so they arrive as ISO. */
export type Row = Omit<ListingRow, 'createdAt' | 'soldDate'> & {
  createdAt: string;
  /** Null on everything that has not sold. */
  soldDate: string | null;
};

/**
 * CSS module keys are typed as possibly undefined, so the class is picked
 * here rather than held in a Record — the same shape toast.tsx uses.
 */
function statusClass(status: ListingStatus): string | undefined {
  switch (status) {
    case 'live':
      return styles.live;
    case 'under_offer':
    case 'sold':
      return styles.offer;
    case 'withdrawn':
      return styles.gone;
    default:
      return styles.draft;
  }
}

const STATUS_LABEL: Record<ListingStatus, string> = {
  live: 'Live',
  draft: 'Draft',
  pending: 'Pending approval',
  under_offer: 'Under offer',
  sold: 'Sold',
  withdrawn: 'Withdrawn',
};

const AUD = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  maximumFractionDigits: 0,
});

/**
 * What to show as the price.
 *
 * priceDisplay is the copy the agency wrote and is preferred whenever it
 * exists; the numbers are the search range and are only formatted when there
 * is no copy. The display string is never parsed — non-negotiable #6.
 */
function priceOf(row: Row): { main: string; hint?: string } {
  /**
   * A sold listing shows what it SOLD for, not what the ad asked.
   *
   * This column read `price_display` for every row, which on a sold listing is
   * the copy from a campaign that has already ended — so the agency's own book
   * reported the asking price of a house somebody had already bought for
   * something else, while the public property page showed the real figure. The
   * asking price moves to the hint, because "listed at X, sold for Y" is the
   * one comparison an agency actually wants here.
   */
  // Number.isFinite, not `!== null`. NaN is not null, so the weaker guard let a
  // missing price through and printed "$NaN" in the price column. A sold row
  // whose figure did not arrive falls through to the ordinary price below,
  // which is wrong-but-readable rather than broken.
  if (row.status === 'sold' && Number.isFinite(row.soldPrice)) {
    const asked = row.priceDisplay ?? (row.priceFrom ? AUD.format(row.priceFrom) : null);
    return {
      main: AUD.format(row.soldPrice as number),
      ...(asked ? { hint: `Listed at ${asked}` } : {}),
    };
  }

  if (row.channel === 'rent' || row.channel === 'leased') {
    return { main: row.rentPw ? `${AUD.format(row.rentPw)} pw` : 'Contact agent' };
  }
  if (row.priceDisplay) {
    const range =
      row.priceFrom && row.priceTo
        ? `${AUD.format(row.priceFrom)} – ${AUD.format(row.priceTo)}`
        : row.priceFrom
          ? `from ${AUD.format(row.priceFrom)}`
          : undefined;
    return { main: row.priceDisplay, hint: range };
  }
  if (row.priceFrom) return { main: AUD.format(row.priceFrom) };
  return { main: 'Contact agent' };
}

function specs(row: Row): string {
  const parts = [
    row.bedrooms !== null ? `${row.bedrooms} bd` : null,
    row.bathrooms !== null ? `${row.bathrooms} ba` : null,
    row.carSpaces !== null ? `${row.carSpaces} car` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

export function ListingTable({
  rows,
  title,
  subtitle,
  newHref,
  emptyHint,
  editHrefBase,
  canDelete,
  mayPublish,
  counts,
  page,
  pageSize,
  basePath,
  buyerCounts,
}: {
  rows: Row[];
  title: string;
  subtitle: string;
  newHref: string;
  emptyHint: string;
  /** `${editHrefBase}/${id}/edit` — the two surfaces mount listings differently. */
  editHrefBase: string;
  /**
   * Whether this actor may delete, decided by can() on the server.
   *
   * Passed in rather than worked out here: non-negotiable #2 puts every
   * permission decision in can(), and a component comparing roles is exactly
   * what that rule exists to prevent. The server refuses regardless — this
   * only stops the console offering a button that always fails.
   */
  canDelete: boolean;
  /**
   * Whether this actor may put a listing live — owners and admins (ADR 0014),
   * decided by can() on the server. Without it the table offers "Submit for
   * approval" where it would have offered "Publish".
   */
  mayPublish: boolean;
  /**
   * Total / live / draft for the WHOLE book, counted by Postgres.
   *
   * Not derived from `rows` any more. They were, which is why this table used
   * to be handed every listing the agency had ever written: two numbers in the
   * header were holding the entire query open.
   */
  counts: ListingCounts;
  /** 1-based, from ?page= . */
  page: number;
  pageSize: number;
  /** Where the pager's links point — the two surfaces mount listings differently. */
  basePath: string;
  /**
   * ADR 0060: how many buyers' briefs fit each listing on this page, counted by core in ONE statement
   * over the contacts this person may read. Absent: the column is not drawn.
   */
  buyerCounts?: Record<string, number>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  /** Which row is one click away from deletion. Null when nothing is armed. */
  const [confirming, setConfirming] = useState<string | null>(null);
  /** The row whose sale is being recorded, if the dialog is open. */
  const [selling, setSelling] = useState<Row | null>(null);

  /**
   * The status badge flips before the server answers.
   *
   * Publishing is one round trip to another region, and watching an unchanged
   * row for a second reads as "the click did nothing". React reverts this on
   * its own when the transition ends, so a failed action needs no undo path —
   * the row simply goes back to what the server still says it is.
   */
  const [view, applyOptimistic] = useOptimistic(
    { rows, ...counts },
    (
      current: { rows: Row[] } & ListingCounts,
      change: { id: string; status: ListingStatus } | { id: string; remove: true },
    ) => {
      const row = current.rows.find((r) => r.id === change.id);
      if (!row) return current;

      // The counts move with the row. They come from the server now, so a
      // publish that only changed the badge would leave the header saying
      // "Live 3" above four live rows until the page came back.
      const shift = (
        state: { rows: Row[] } & ListingCounts,
        status: ListingStatus,
        by: number,
      ) => ({
        ...state,
        live: status === 'live' ? state.live + by : state.live,
        draft: status === 'draft' ? state.draft + by : state.draft,
        pending: status === 'pending' ? state.pending + by : state.pending,
      });

      if ('remove' in change) {
        const next = shift({ ...current, total: current.total - 1 }, row.status, -1);
        return { ...next, rows: current.rows.filter((r) => r.id !== change.id) };
      }

      const next = shift(shift(current, row.status, -1), change.status, 1);
      return {
        ...next,
        rows: current.rows.map((r) =>
          r.id === change.id ? { ...r, status: change.status } : r,
        ),
      };
    },
  );

  const optimisticRows = view.rows;
  const pages = Math.max(1, Math.ceil(view.total / pageSize));
  const pageHref = (n: number) => (n <= 1 ? basePath : `${basePath}?page=${n}`);

  const MOVED: Record<'live' | 'draft' | 'pending' | 'under_offer' | 'withdrawn', string> = {
    live: 'Listing is live',
    draft: 'Back to draft',
    pending: 'Submitted for approval',
    under_offer: 'Marked under offer',
    withdrawn: 'Listing withdrawn',
  };

  function move(row: Row, next: 'live' | 'draft' | 'pending' | 'under_offer' | 'withdrawn') {
    startTransition(async () => {
      applyOptimistic({ id: row.id, status: next });

      const result = await setListingStatusAction(row.id, next);

      if (!result.ok) {
        toast({ variant: 'error', title: 'Status not changed', description: result.error });
        return;
      }

      toast({
        variant: 'success',
        title: MOVED[next],
        description:
          next === 'live'
            ? `${row.address} is now on the public site.`
            : next === 'pending'
              ? `An owner or admin will review ${row.address} before it goes public.`
              : next === 'draft' && row.status === 'pending'
                ? `${row.address} is back to draft and no longer waiting for approval.`
            : next === 'under_offer'
              ? `${row.address} is off the public site while the offer stands.`
              : `${row.address} is no longer public.`,
      });

      // Re-read from the server so the optimistic value is replaced by the
      // real one rather than merely agreeing with it.
      router.refresh();
    });
  }

  /**
   * Record a sale.
   *
   * Apart from `move` because it carries the figures, and because the dialog
   * has to stay open if the server refuses them — closing it would throw away
   * what was typed and leave the agent guessing which field was wrong. It
   * closes on success only.
   */
  function sell(row: Row, draft: SoldDraft) {
    startTransition(async () => {
      applyOptimistic({ id: row.id, status: 'sold' });

      const result = await setListingStatusAction(row.id, 'sold', draft);

      if (!result.ok) {
        toast({ variant: 'error', title: 'Sale not recorded', description: result.error });
        return;
      }

      setSelling(null);
      toast({
        variant: 'success',
        title: 'Sale recorded',
        description: `${row.address} is off the market, and its sale history is now public.`,
      });
      router.refresh();
    });
  }

  /**
   * Delete, once the second click confirms it.
   *
   * The row disappears before the server answers, like a publish does, but the
   * refusals here are ordinary rather than exceptional — a live listing must be
   * withdrawn first, and only an admin may delete at all. Those come back as a
   * message written in packages/core, so the rule is stated in one place and
   * this only has to show it.
   */
  function remove(row: Row) {
    setConfirming(null);
    startTransition(async () => {
      applyOptimistic({ id: row.id, remove: true });

      const result = await deleteListingAction(row.id);

      if (!result.ok) {
        toast({
          variant: result.code === 'conflict' ? 'warning' : 'error',
          title: 'Listing not deleted',
          description: result.error,
        });
        // The optimistic removal unwinds on its own when the transition ends,
        // so the row comes back without an undo path of its own.
        return;
      }

      toast({
        variant: 'success',
        title: 'Listing deleted',
        description: `${row.address} is gone. The property record it sat on was kept.`,
      });

      router.refresh();
    });
  }

  /** Rows ticked for bulk approval. Only pending rows can be ticked. */
  const [picked, setPicked] = useState<Set<string>>(new Set());
  /** "Approve all" asks once more, like delete does. */
  const [confirmAll, setConfirmAll] = useState(false);
  const pendingOnPage = optimisticRows.filter((r) => r.status === 'pending');
  const pickedHere = pendingOnPage.filter((r) => picked.has(r.id));
  const allPageTicked = pendingOnPage.length > 0 && pickedHere.length === pendingOnPage.length;

  function togglePick(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function approveMany(ids: string[] | undefined) {
    setConfirmAll(false);
    startTransition(async () => {
      const result = await approveListingsAction(ids);
      if (!result.ok) {
        toast({ variant: 'error', title: 'Nothing was approved', description: result.error });
        return;
      }
      setPicked(new Set());
      toast({
        variant: result.approved ? 'success' : 'warning',
        title: result.approved === 1 ? '1 listing is live' : `${result.approved} listings are live`,
        description:
          [
            result.approved ? 'They are now on the public site.' : 'None of them was still waiting for approval.',
            result.skipped ? `${result.skipped} were skipped because they were no longer waiting.` : '',
            result.remaining ? `More are still waiting — approve again to do the next batch.` : '',
          ]
            .filter(Boolean)
            .join(' '),
      });
      router.refresh();
    });
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.sub}>{subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {/* ADR 0104: every listing in this member's scope, in the import's own columns. */}
          <ExportLink href="/api/exports/listings" className={styles.add}>
            <span className={styles.glyphSm} aria-hidden>
              download
            </span>
            Export CSV
          </ExportLink>
          <Link href={newHref.replace(/\/new$/, '/import')} className={styles.add} prefetch={false}>
            <span className={styles.glyphSm} aria-hidden>
              upload_file
            </span>
            Import from CSV
          </Link>
          <Link href={newHref} className={styles.add} prefetch>
            <span className={styles.glyphSm} aria-hidden>
              add_home
            </span>
            Add listing
          </Link>
        </div>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Total</div>
          <div className={styles.statVal}>{view.total}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Live</div>
          <div className={styles.statVal}>{view.live}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Drafts</div>
          <div className={styles.statVal}>{view.draft}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Awaiting approval</div>
          <div className={styles.statVal}>{view.pending}</div>
        </div>
      </div>

      {mayPublish && view.pending > 0 ? (
        <div
          role="region"
          aria-label="Approve waiting listings"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', margin: '0 0 0.75rem' }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
            {view.pending} waiting for approval
            {pickedHere.length ? ` · ${pickedHere.length} selected` : ''}
          </span>
          {pickedHere.length ? (
            <button
              type="button"
              className={styles.btn}
              disabled={isPending}
              onClick={() => approveMany(pickedHere.map((r) => r.id))}
            >
              Approve selected ({pickedHere.length})
            </button>
          ) : null}
          {confirmAll ? (
            <>
              <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={isPending} onClick={() => approveMany(undefined)}>
                Yes, publish all {view.pending}
              </button>
              <button type="button" className={styles.btn} disabled={isPending} onClick={() => setConfirmAll(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className={styles.btn} disabled={isPending} onClick={() => setConfirmAll(true)}>
              Approve all {view.pending}
            </button>
          )}
          {confirmAll ? (
            <span style={{ fontSize: '0.8125rem' }}>This puts every waiting listing, on every page, on the public site.</span>
          ) : null}
        </div>
      ) : null}

      <div className={styles.card}>
        {optimisticRows.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No listings yet</p>
            <p className={styles.emptyHint}>{emptyHint}</p>
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                {mayPublish && view.pending > 0 ? (
                  <th style={{ width: '2rem' }}>
                    <input
                      type="checkbox"
                      aria-label="Select every waiting listing on this page"
                      checked={allPageTicked}
                      disabled={pendingOnPage.length === 0 || isPending}
                      onChange={() => setPicked(allPageTicked ? new Set() : new Set(pendingOnPage.map((r) => r.id)))}
                    />
                  </th>
                ) : null}
                <th>Address</th>
                <th>Specs</th>
                <th>Price</th>
                <th>Agents</th>
                <th>Status</th>
                {buyerCounts ? <th>Buyers</th> : null}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {optimisticRows.map((row) => {
                const price = priceOf(row);
                return (
                  <tr key={row.id}>
                    {mayPublish && view.pending > 0 ? (
                      <td>
                        {row.status === 'pending' ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.address}`}
                            checked={picked.has(row.id)}
                            disabled={isPending}
                            onChange={() => togglePick(row.id)}
                          />
                        ) : null}
                      </td>
                    ) : null}
                    <td>
                      <div className={styles.addr}>{row.address}</div>
                      {row.headline ? <div className={styles.headline}>{row.headline}</div> : null}
                    </td>
                    <td className={styles.specs}>{specs(row)}</td>
                    <td className={styles.price}>
                      {price.main}
                      {price.hint ? <div className={styles.priceHint}>{price.hint}</div> : null}
                    </td>
                    <td>{row.agents.join(', ') || '—'}</td>
                    <td>
                      <span className={`${styles.badge} ${statusClass(row.status)}`}>
                        {STATUS_LABEL[row.status]}
                      </span>
                    </td>
                    {buyerCounts ? (
                      <td>
                        {buyerCounts[row.id] ? (
                          <Link
                            href={`${editHrefBase}/${row.id}/edit?tab=buyers`}
                            className={styles.buyersChip}
                            aria-label={`${buyerCounts[row.id]} matching buyers`}
                          >
                            <span className={styles.glyphSm} aria-hidden>
                              person_search
                            </span>
                            {buyerCounts[row.id]}
                          </Link>
                        ) : (
                          <span className={styles.buyersNone} aria-label="No matching buyers">
                            0
                          </span>
                        )}
                      </td>
                    ) : null}
                    <td>
                      <div className={styles.actions}>
                        {row.status === 'live' || row.status === 'under_offer' ? (
                          <button
                            type="button"
                            className={styles.btn}
                            disabled={isPending}
                            onClick={() => move(row, 'withdrawn')}
                          >
                            Withdraw
                          </button>
                        ) : row.status === 'sold' ? null : row.status === 'pending' ? (
                          /*
                            Waiting for approval (ADR 0014). An owner or admin
                            approves it straight to live or sends it back to
                            draft; the agent who submitted it can only take the
                            submission back.
                          */
                          mayPublish ? (
                            <>
                              <button
                                type="button"
                                className={styles.btn}
                                disabled={isPending}
                                onClick={() => move(row, 'live')}
                              >
                                <span className={styles.glyphSm} aria-hidden>
                                  task_alt
                                </span>
                                Approve &amp; publish
                              </button>
                              <button
                                type="button"
                                className={styles.btn}
                                disabled={isPending}
                                onClick={() => move(row, 'draft')}
                              >
                                Send back
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={styles.btn}
                              disabled={isPending}
                              onClick={() => move(row, 'draft')}
                            >
                              Cancel submission
                            </button>
                          )
                        ) : mayPublish ? (
                          <button
                            type="button"
                            className={styles.btn}
                            disabled={isPending}
                            onClick={() => move(row, 'live')}
                          >
                            <span className={styles.glyphSm} aria-hidden>
                              public
                            </span>
                            Publish
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.btn}
                            disabled={isPending}
                            onClick={() => move(row, 'pending')}
                          >
                            <span className={styles.glyphSm} aria-hidden>
                              send
                            </span>
                            Submit for approval
                          </button>
                        )}

                        {/*
                          Under offer, then sold — the two steps of a sale, and
                          neither existed in this UI before. `under_offer` takes
                          the ad off the public site and hides the property's
                          past sale prices while the deal is live; `sold` ends
                          the campaign and publishes the history.

                          Rentals are excluded: a lease is not a sale, and
                          sold_price on a rental listing would put a purchase
                          price on the public timeline of a house nobody bought.
                        */}
                        {(row.status === 'live' || row.status === 'under_offer') &&
                        row.channel !== 'rent' &&
                        row.channel !== 'leased' ? (
                          <>
                            {row.status === 'live' ? (
                              <button
                                type="button"
                                className={styles.btn}
                                disabled={isPending}
                                onClick={() => move(row, 'under_offer')}
                              >
                                Under offer
                              </button>
                            ) : null}

                            <button
                              type="button"
                              className={styles.btn}
                              disabled={isPending}
                              onClick={() => setSelling(row)}
                            >
                              <span className={styles.glyphSm} aria-hidden>
                                sell
                              </span>
                              Mark sold
                            </button>
                          </>
                        ) : null}

                        <Link
                          href={`${editHrefBase}/${row.id}/edit`}
                          className={styles.btn}
                          prefetch
                        >
                          <span className={styles.glyphSm} aria-hidden>
                            edit
                          </span>
                          Edit
                        </Link>

                        {canDelete ? (
                          confirming === row.id ? (
                            <>
                              <button
                                type="button"
                                className={`${styles.btn} ${styles.btnDanger}`}
                                disabled={isPending}
                                onClick={() => remove(row)}
                              >
                                Delete for good
                              </button>
                              <button
                                type="button"
                                className={styles.btn}
                                disabled={isPending}
                                onClick={() => setConfirming(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnQuiet}`}
                              disabled={isPending}
                              // Two clicks rather than a browser confirm(): the
                              // dialog blocks the whole tab and reads as a page
                              // error, and this row's own buttons are where the
                              // user is already looking.
                              onClick={() => setConfirming(row.id)}
                            >
                              <span className={styles.glyphSm} aria-hidden>
                                delete
                              </span>
                              Delete
                            </button>
                          )
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/*
        Only when there is somewhere to go. Plain links, so Back and Forward
        work and a page of the book can be sent to someone — the same reason
        the public search pages through the URL rather than through state.
      */}
      {pages > 1 ? (
        <nav className={styles.pager} aria-label="Pages">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={styles.pageLink} rel="prev">
              Previous
            </Link>
          ) : (
            <span className={`${styles.pageLink} ${styles.pageLinkOff}`}>Previous</span>
          )}
          <span className={styles.pageOf}>
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className={styles.pageLink} rel="next">
              Next
            </Link>
          ) : (
            <span className={`${styles.pageLink} ${styles.pageLinkOff}`}>Next</span>
          )}
        </nav>
      ) : null}

      {/*
        One dialog for the whole table, keyed on the row it was opened from.
        Mounted last so it sits above the rows without either needing a
        stacking context of its own.
      */}
      {selling ? (
        <MarkSoldDialog
          address={selling.address}
          {...(priceOf(selling).main !== 'Contact agent'
            ? { priceHint: priceOf(selling).main }
            : {})}
          busy={isPending}
          onCancel={() => setSelling(null)}
          onConfirm={(draft) => sell(selling, draft)}
        />
      ) : null}
    </div>
  );
}
