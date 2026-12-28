'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setListingStatusAction } from '@/lib/listing-actions';
import { useToast } from '@/components/toast';
import { MarkSoldDialog, type SoldDraft } from '@/components/mark-sold-dialog';
import { Icon, MOVED, sellable, type Move } from './stitch-ui';
import s from './stitch.module.css';

/**
 * The status moves in a listing's own header, so publishing, withdrawing or recording the sale no longer means going
 * back to All Listings. The same actions and the same rules as the All Listings row menu (`sellable`, and Publish or
 * Submit by `mayPublish` from can()); the server asks can() again on every move.
 */
export function WorkspaceStatus({
  listingId,
  address,
  status,
  channel,
  mayPublish,
  priceHint,
}: {
  listingId: string;
  address: string;
  status: string;
  channel: string;
  mayPublish: boolean;
  priceHint?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, start] = useTransition();
  const [selling, setSelling] = useState(false);
  const row = { status, channel };

  function move(next: Move) {
    // Taking a live ad down is the one move here a stray click should not make.
    if (next === 'withdrawn' && !window.confirm(`Withdraw ${address}? It comes off the public site straight away.`)) return;
    start(async () => {
      const r = await setListingStatusAction(listingId, next);
      if (!r.ok) {
        toast({ variant: 'error', title: 'Status not changed', description: r.error });
        return;
      }
      toast({ variant: 'success', title: MOVED[next], ...(next === 'live' ? { description: `${address} is now on the public site.` } : {}) });
      router.refresh();
    });
  }

  function sell(draft: SoldDraft) {
    start(async () => {
      const r = await setListingStatusAction(listingId, 'sold', draft);
      if (!r.ok) {
        toast({ variant: 'error', title: 'Sale not recorded', description: r.error });
        return;
      }
      setSelling(false);
      toast({ variant: 'success', title: 'Sale recorded', description: `${address} is off the market, and its sale history is now public.` });
      router.refresh();
    });
  }

  const button = (icon: string, label: string, onClick: () => void, blue = false) => (
    <button key={label} type="button" className={`${blue ? s.btnBlue : s.btn} ${s.btnSm}`} disabled={busy} onClick={onClick}>
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </button>
  );

  const buttons =
    status === 'live' || status === 'under_offer'
      ? [
          status === 'live' && sellable(row) ? button('handshake', 'Under offer', () => move('under_offer')) : null,
          sellable(row) ? button('sell', 'Mark sold', () => setSelling(true)) : null,
          button('unpublished', 'Withdraw', () => move('withdrawn')),
        ]
      : status === 'pending'
        ? mayPublish
          ? [button('task_alt', 'Approve & publish', () => move('live'), true), button('undo', 'Send back', () => move('draft'))]
          : [button('undo', 'Cancel submission', () => move('draft'))]
        : status === 'sold'
          ? []
          : mayPublish
            ? [button('public', 'Publish', () => move('live'), true)]
            : [button('send', 'Submit for approval', () => move('pending'), true)];

  if (!buttons.some(Boolean)) return null;
  return (
    <>
      <div role="group" aria-label="Listing status" className={s.wsButtons}>
        {buttons}
      </div>
      {selling ? <MarkSoldDialog address={address} {...(priceHint ? { priceHint } : {})} busy={busy} onCancel={() => setSelling(false)} onConfirm={sell} /> : null}
    </>
  );
}
