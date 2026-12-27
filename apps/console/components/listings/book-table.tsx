'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import type { ListingCard, ListingStatus } from '@repo/core/listings';
import { approveListingsAction, deleteListingAction, setListingStatusAction } from '@/lib/listing-actions';
import { useToast } from '@/components/toast';
import { MarkSoldDialog, type SoldDraft } from '@/components/mark-sold-dialog';
import { Icon, methodLabel, N, priceOf, shortAddress, specLine, StatusPill, Thumb, typeLabel } from './stitch-ui';
import s from './stitch.module.css';

/** Dates do not survive the server/client boundary, so they arrive as ISO; the photo as its URL. */
export type BookRow = Omit<ListingCard, 'createdAt' | 'soldDate' | 'publishedAt'> & {
  createdAt: string;
  soldDate: string | null;
  publishedAt: string | null;
  photoUrl: string | null;
};

type Move = 'live' | 'draft' | 'pending' | 'under_offer' | 'withdrawn';
const MOVED: Record<Move, string> = {
  live: 'Listing is live',
  draft: 'Back to draft',
  pending: 'Submitted for approval',
  under_offer: 'Marked under offer',
  withdrawn: 'Listing withdrawn',
};

/**
 * Rentals cannot be sold: a lease is not a sale, and a sold price on a rental would put a purchase price on the
 * public timeline of a house nobody bought. The one rule for the Under offer and Mark sold actions.
 */
function sellable(r: BookRow): boolean {
  return (r.status === 'live' || r.status === 'under_offer') && r.channel !== 'rent' && r.channel !== 'leased';
}

/**
 * The All Listings table (Stitch). Every action the old listings table had is here, asked of the same server actions,
 * and offered by the same rules: Publish or Submit for approval (ADR 0014, by `mayPublish` from can()), Approve and
 * Send back, Under offer and Mark sold (sale and land only), Withdraw, Edit, Delete (by `canDelete` from can()), and
 * approving waiting listings in bulk. The status flips before the server answers and reverts on its own if refused.
 */
export function BookTable({
  rows,
  view,
  base,
  canDelete,
  mayPublish,
  pending,
  showViews,
  showLeads,
  buyerCounts,
  empty,
}: {
  rows: BookRow[];
  view: 'list' | 'grid';
  base: string;
  canDelete: boolean;
  mayPublish: boolean;
  /** Waiting for approval across the whole book, not this page. */
  pending: number;
  showViews: boolean;
  showLeads: boolean;
  /** ADR 0060: matching buyers per listing on this page. Absent: the column is not drawn. */
  buyerCounts?: Record<string, number>;
  empty: { title: string; text: string };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [selling, setSelling] = useState<BookRow | null>(null);
  const [menu, setMenu] = useState<{ id: string; top: number; above: number; left: number } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);

  const [list, applyOptimistic] = useOptimistic(rows, (current: BookRow[], change: { id: string; status: ListingStatus } | { id: string; remove: true }) =>
    'remove' in change ? current.filter((r) => r.id !== change.id) : current.map((r) => (r.id === change.id ? { ...r, status: change.status } : r)),
  );

  function move(row: BookRow, next: Move) {
    setMenu(null);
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
      router.refresh();
    });
  }

  /** The dialog stays open if the server refuses the figures, so what was typed is not lost. */
  function sell(row: BookRow, draft: SoldDraft) {
    startTransition(async () => {
      applyOptimistic({ id: row.id, status: 'sold' });
      const result = await setListingStatusAction(row.id, 'sold', draft);
      if (!result.ok) {
        toast({ variant: 'error', title: 'Sale not recorded', description: result.error });
        return;
      }
      setSelling(null);
      toast({ variant: 'success', title: 'Sale recorded', description: `${row.address} is off the market, and its sale history is now public.` });
      router.refresh();
    });
  }

  function remove(row: BookRow) {
    setConfirming(null);
    setMenu(null);
    startTransition(async () => {
      applyOptimistic({ id: row.id, remove: true });
      const result = await deleteListingAction(row.id);
      if (!result.ok) {
        toast({ variant: result.code === 'conflict' ? 'warning' : 'error', title: 'Listing not deleted', description: result.error });
        return;
      }
      toast({ variant: 'success', title: 'Listing deleted', description: `${row.address} is gone. The property record it sat on was kept.` });
      router.refresh();
    });
  }

  const pendingHere = list.filter((r) => r.status === 'pending');
  const pickedHere = pendingHere.filter((r) => picked.has(r.id));
  const allTicked = pendingHere.length > 0 && pickedHere.length === pendingHere.length;
  const ticks = mayPublish && pending > 0;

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
        description: [
          result.approved ? 'They are now on the public site.' : 'None of them was still waiting for approval.',
          result.skipped ? `${result.skipped} were skipped because they were no longer waiting.` : '',
          result.remaining ? 'More are still waiting — approve again to do the next batch.' : '',
        ].filter(Boolean).join(' '),
      });
      router.refresh();
    });
  }

  const open = list.find((r) => r.id === menu?.id) ?? null;
  const workspace = (r: BookRow) => `${base}/${r.id}/edit?tab=overview`;

  return (
    <>
      {ticks ? (
        <div role="region" aria-label="Approve waiting listings" className={s.approveBar}>
          <strong>
            {N.format(pending)} waiting for approval{pickedHere.length ? ` · ${pickedHere.length} selected` : ''}
          </strong>
          {pickedHere.length ? (
            <button type="button" className={`${s.btnXs} ${s.btnXsBlue}`} disabled={isPending} onClick={() => approveMany(pickedHere.map((r) => r.id))}>
              Approve selected ({pickedHere.length})
            </button>
          ) : null}
          {confirmAll ? (
            <>
              <button type="button" className={`${s.btnXs} ${s.btnXsBlue}`} disabled={isPending} onClick={() => approveMany(undefined)}>
                Yes, publish all {pending}
              </button>
              <button type="button" className={s.btnXs} disabled={isPending} onClick={() => setConfirmAll(false)}>
                Cancel
              </button>
              <span>This puts every waiting listing, on every page, on the public site.</span>
            </>
          ) : (
            <button type="button" className={s.btnXs} disabled={isPending} onClick={() => setConfirmAll(true)}>
              Approve all {pending}
            </button>
          )}
        </div>
      ) : null}

      {list.length === 0 ? (
        <section className={s.tableWrap}>
          <div className={s.emptyBox}>
            <p className={s.emptyTitle}>{empty.title}</p>
            <p className={s.emptyText}>{empty.text}</p>
          </div>
        </section>
      ) : view === 'grid' ? (
        <section aria-label="All listings" className={s.gridCards}>
          {list.map((r) => {
            const price = priceOf(r);
            return (
              <Link key={r.id} href={workspace(r)} className={s.gridCard}>
                {r.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the media host's URL
                  <img src={r.photoUrl} alt={r.address} className={s.gridPhoto} loading="lazy" />
                ) : (
                  <div className={s.gridPhoto}>
                    <Icon name="home" size={28} />
                  </div>
                )}
                <div className={s.gridBody}>
                  <div className={s.between}>
                    <span className={s.mono}>{[r.listingNumber, `${r.state} ${r.postcode}`].filter(Boolean).join(' · ')}</span>
                    <StatusPill status={r.status} channel={r.channel} />
                  </div>
                  <p className={s.tdName}>{shortAddress(r.address)}</p>
                  <p className={s.variant}>{typeLabel(r.propertyType)} · {methodLabel(r)} · {specLine(r)}</p>
                  <p className={s.strong}>{price.main}</p>
                </div>
              </Link>
            );
          })}
        </section>
      ) : (
        <section aria-label="All listings table" className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>
                  {ticks ? (
                    <input
                      type="checkbox"
                      className={s.check}
                      aria-label="Select every waiting listing on this page"
                      checked={allTicked}
                      disabled={pendingHere.length === 0 || isPending}
                      onChange={() => setPicked(allTicked ? new Set() : new Set(pendingHere.map((r) => r.id)))}
                    />
                  ) : null}
                </th>
                <th>Property</th>
                <th>Type &amp; Method</th>
                <th>Status</th>
                <th>Price Guide</th>
                <th>Specs</th>
                {showViews ? <th className={s.center}>Views</th> : null}
                {showLeads ? <th className={s.center}>Enquiries</th> : null}
                {showLeads ? <th className={s.center}>Offers</th> : null}
                <th>Assigned</th>
                <th>Workspace</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const price = priceOf(r);
                return (
                  <tr key={r.id}>
                    <td>
                      {ticks && r.status === 'pending' ? (
                        <input
                          type="checkbox"
                          className={s.check}
                          aria-label={`Select ${r.address}`}
                          checked={picked.has(r.id)}
                          disabled={isPending}
                          onChange={() =>
                            setPicked((p) => {
                              const n = new Set(p);
                              if (n.has(r.id)) n.delete(r.id);
                              else n.add(r.id);
                              return n;
                            })
                          }
                        />
                      ) : null}
                    </td>
                    <td>
                      <div className={s.propCell}>
                        <Thumb src={r.photoUrl} alt={r.address} size={40} />
                        <div>
                          <p className={s.tdName}>
                            <Link href={workspace(r)}>{shortAddress(r.address)}</Link>
                          </p>
                          <p className={s.mono}>{[r.listingNumber, `${r.state} ${r.postcode}`].filter(Boolean).join(' · ')}</p>
                        </div>
                      </div>
                    </td>
                    <td className={s.small}>
                      {typeLabel(r.propertyType)} · {methodLabel(r)}
                    </td>
                    <td>
                      <StatusPill status={r.status} channel={r.channel} wide />
                    </td>
                    <td className={s.strong}>
                      {price.main}
                      {/* Only a sale's asking copy earns a second line; a range under the copy would wrap every row. */}
                      {price.hint && r.status === 'sold' ? <div className={s.priceHint}>{price.hint}</div> : null}
                    </td>
                    <td className={`${s.small} ${s.variant}`}>{specLine(r)}</td>
                    {showViews ? <td className={s.center}>{r.views === null ? '—' : N.format(r.views)}</td> : null}
                    {showLeads ? <td className={`${s.center} ${s.blueNum}`}>{r.enquiries === null ? '—' : N.format(r.enquiries)}</td> : null}
                    {showLeads ? <td className={`${s.center} ${s.strong}`}>{r.offers === null ? '—' : N.format(r.offers)}</td> : null}
                    <td className={s.small} title={r.agents.join(', ') || undefined}>
                      {r.agents[0] ?? '—'}
                      {r.agents.length > 1 ? <span className={s.muted}> +{r.agents.length - 1}</span> : null}
                    </td>
                    <td>
                      <div className={s.wsCell}>
                        {/* Matching buyers ride in the workspace cell, so the table keeps the mock's columns. */}
                        {buyerCounts?.[r.id] ? (
                          <Link href={`${base}/${r.id}/edit?tab=buyers`} className={s.buyers} aria-label={`${buyerCounts[r.id]} matching buyers`}>
                            <Icon name="person_search" size={14} />
                            {buyerCounts[r.id]}
                          </Link>
                        ) : null}
                        <Link href={workspace(r)} className={s.eye} aria-label={`View ${r.address}`}>
                          <Icon name="visibility" size={18} />
                        </Link>
                        <button
                          type="button"
                          className={`${s.moreBtn} ${menu?.id === r.id ? s.moreBtnOn : ''}`}
                          aria-label={`More actions for ${r.address}`}
                          aria-haspopup="menu"
                          aria-expanded={menu?.id === r.id}
                          onClick={(e) => {
                            if (menu?.id === r.id) return setMenu(null);
                            const box = e.currentTarget.getBoundingClientRect();
                            setConfirming(null);
                            setMenu({ id: r.id, top: box.bottom + 4, above: box.top - 4, left: Math.max(8, box.right - 220) });
                          }}
                        >
                          <Icon name="more_horiz" size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {open && menu ? (
        <RowMenu at={menu} onClose={() => setMenu(null)}>
          {open.status === 'live' || open.status === 'under_offer' ? (
            <>
              {open.status === 'live' && sellable(open) ? (
                <MenuItem icon="handshake" label="Under offer" disabled={isPending} onClick={() => move(open, 'under_offer')} />
              ) : null}
              {sellable(open) ? (
                <MenuItem icon="sell" label="Mark sold" disabled={isPending} onClick={() => { setMenu(null); setSelling(open); }} />
              ) : null}
              <MenuItem icon="unpublished" label="Withdraw" disabled={isPending} onClick={() => move(open, 'withdrawn')} />
            </>
          ) : open.status === 'pending' ? (
            mayPublish ? (
              <>
                <MenuItem icon="task_alt" label="Approve & publish" disabled={isPending} onClick={() => move(open, 'live')} />
                <MenuItem icon="undo" label="Send back" disabled={isPending} onClick={() => move(open, 'draft')} />
              </>
            ) : (
              <MenuItem icon="undo" label="Cancel submission" disabled={isPending} onClick={() => move(open, 'draft')} />
            )
          ) : open.status === 'sold' ? null : mayPublish ? (
            <MenuItem icon="public" label="Publish" disabled={isPending} onClick={() => move(open, 'live')} />
          ) : (
            <MenuItem icon="send" label="Submit for approval" disabled={isPending} onClick={() => move(open, 'pending')} />
          )}
          {open.status !== 'sold' ? <div className={s.menuSep} /> : null}
          <Link href={workspace(open)} className={s.menuItem} role="menuitem">
            <Icon name="dashboard" />
            Open workspace
          </Link>
          <Link href={`${base}/${open.id}/edit`} className={s.menuItem} role="menuitem">
            <Icon name="edit" />
            Edit
          </Link>
          {canDelete ? (
            <>
              <div className={s.menuSep} />
              {confirming === open.id ? (
                <>
                  <MenuItem icon="delete_forever" label="Delete for good" danger disabled={isPending} onClick={() => remove(open)} />
                  <MenuItem icon="close" label="Cancel" disabled={isPending} onClick={() => setConfirming(null)} />
                </>
              ) : (
                <MenuItem icon="delete" label="Delete" danger disabled={isPending} onClick={() => setConfirming(open.id)} />
              )}
            </>
          ) : null}
        </RowMenu>
      ) : null}

      {selling ? (
        <MarkSoldDialog
          address={selling.address}
          {...(priceOf(selling).main !== 'Contact agent' ? { priceHint: priceOf(selling).main } : {})}
          busy={isPending}
          onCancel={() => setSelling(null)}
          onConfirm={(draft) => sell(selling, draft)}
        />
      ) : null}
    </>
  );
}

function MenuItem({ icon, label, onClick, disabled, danger }: { icon: string; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" className={`${s.menuItem} ${danger ? s.menuDanger : ''}`} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
      {label}
    </button>
  );
}

/** Fixed to the viewport, so the table's horizontal scroll cannot clip it. Closes on Escape, scroll or a click outside. */
function RowMenu({ at, onClose, children }: { at: { top: number; above: number; left: number }; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(at.top);
  // Opens below its button; a menu that would run off the bottom of the window opens above it instead.
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0;
    setTop(at.top + h > window.innerHeight - 8 && at.above - h >= 8 ? at.above - h : at.top);
  }, [at.top, at.above, children]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('[aria-haspopup="menu"]')) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const scroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', onClose);
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);
  return (
    <div ref={ref} role="menu" className={s.menu} style={{ top, left: at.left }}>
      {children}
    </div>
  );
}
