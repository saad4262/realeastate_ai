'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { logOfferAction, respondToOfferAction } from '@/lib/offer-actions';
import s from './stitch.module.css';
import f from '../listing-form.module.css';

/**
 * ADR 0139: the Offers & Transactions tab's islands. Each is drawn only when the server said this person may (can());
 * each action asks again. Every figure is what the agent typed — nothing is suggested or worked out.
 */

type Answer = 'accepted' | 'countered' | 'declined' | 'under_review';

/** Review & Accept, Counter (with its figure), Decline — and back to review once answered. */
export function OfferAnswer({ listingId, leadId, status }: { listingId: string; leadId: string; status: Answer }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [countering, setCountering] = useState(false);
  const [counter, setCounter] = useState('');

  function send(next: Answer, amount: string | null = null) {
    setError(null);
    start(async () => {
      const r = await respondToOfferAction(listingId, leadId, next, amount);
      if (!r.ok) setError(r.error);
      else setCountering(false);
      router.refresh();
    });
  }

  if (status !== 'under_review') {
    return (
      <div className={s.offerActions}>
        <button type="button" className={s.btnXsGhost} disabled={busy} onClick={() => send('under_review')}>
          Back to review
        </button>
        {error ? <p className={s.errorText} role="alert">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className={s.offerActions}>
      {countering ? (
        <form
          className={s.offerActions}
          onSubmit={(e) => {
            e.preventDefault();
            send('countered', counter);
          }}
        >
          <label className={s.offerActions}>
            <span className={s.kvLabel}>Counter at $</span>
            <input
              className={s.counterInput}
              inputMode="numeric"
              value={counter}
              onChange={(e) => setCounter(e.target.value.replace(/[^\d.]/g, ''))}
              aria-label="Counter-offer in dollars"
              autoFocus
              required
            />
          </label>
          <button type="submit" className={s.btnXsBlue} disabled={busy || !counter}>
            Send counter
          </button>
          <button type="button" className={s.btnXsGhost} disabled={busy} onClick={() => setCountering(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          <button
            type="button"
            className={s.btnXsBlue}
            disabled={busy}
            onClick={() => {
              if (window.confirm('Mark this offer accepted? This records the answer; the contract and the deal are still done on the Deal below.')) send('accepted');
            }}
          >
            Review &amp; Accept
          </button>
          <button type="button" className={s.btnXsGhost} disabled={busy} onClick={() => setCountering(true)}>
            Counter
          </button>
          <button type="button" className={s.btnXsGhost} disabled={busy} onClick={() => send('declined')}>
            Decline
          </button>
        </>
      )}
      {error ? <p className={s.errorText} role="alert">{error}</p> : null}
    </div>
  );
}

const EMPTY = { name: '', email: '', phone: '', amount: '', depositPct: '', financeDays: '', settlementDays: '', message: '' };

/** Log an offer taken by phone or in person. Opens itself when the page is reached by the header's Log Offer. */
export function LogOffer({ listingId }: { listingId: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDetailsElement>(null);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [v, setV] = useState(EMPTY);
  const [unconditional, setUnconditional] = useState(false);

  useEffect(() => {
    if (window.location.hash === '#log-offer' && ref.current) {
      ref.current.open = true;
      ref.current.scrollIntoView({ block: 'start' });
    }
  }, []);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  return (
    <details ref={ref} id="log-offer" className={s.card}>
      <summary className={s.between} style={{ cursor: 'pointer', listStyle: 'none' }}>
        <h2 className={s.cardTitle}>Log Offer</h2>
        <span className={s.linkSm}>Record an offer taken by phone or in person</span>
      </summary>
      <form
        className={f.form}
        style={{ marginTop: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setDone(false);
          start(async () => {
            const r = await logOfferAction({
              listingId,
              name: v.name,
              email: v.email,
              phone: v.phone || null,
              amount: v.amount,
              message: v.message || null,
              unconditional,
              depositPct: v.depositPct,
              financeDays: unconditional ? '' : v.financeDays,
              settlementDays: v.settlementDays,
            });
            if (!r.ok) return setError(r.error);
            setV(EMPTY);
            setUnconditional(false);
            setDone(true);
            router.refresh();
          });
        }}
      >
        <div className={f.grid}>
          <div className={f.field}>
            <label htmlFor="offer-name">Buyer name</label>
            <input id="offer-name" className={f.input} value={v.name} onChange={set('name')} required maxLength={120} />
          </div>
          <div className={f.field}>
            <label htmlFor="offer-email">Buyer email</label>
            <input id="offer-email" type="email" className={f.input} value={v.email} onChange={set('email')} required />
          </div>
          <div className={f.field}>
            <label htmlFor="offer-phone">Phone (optional)</label>
            <input id="offer-phone" className={f.input} value={v.phone} onChange={set('phone')} maxLength={40} />
          </div>
          <div className={f.field}>
            <label htmlFor="offer-amount">Offer ($)</label>
            <input id="offer-amount" inputMode="numeric" className={f.input} value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value.replace(/[^\d.]/g, '') })} required placeholder="910000" />
          </div>
          <div className={f.field}>
            <label htmlFor="offer-deposit">Deposit (%)</label>
            <input id="offer-deposit" inputMode="decimal" className={f.input} value={v.depositPct} onChange={set('depositPct')} placeholder="10" />
          </div>
          <div className={f.field}>
            <label htmlFor="offer-finance">Subject to finance (days)</label>
            <input id="offer-finance" inputMode="numeric" className={f.input} value={unconditional ? '' : v.financeDays} onChange={set('financeDays')} disabled={unconditional} placeholder="14" />
          </div>
          <div className={f.field}>
            <label htmlFor="offer-settlement">Settlement (days)</label>
            <input id="offer-settlement" inputMode="numeric" className={f.input} value={v.settlementDays} onChange={set('settlementDays')} placeholder="60" />
          </div>
          <div className={f.field}>
            <span className={f.kindLabel} style={{ fontSize: 11, color: '#6b6b6b' }}>Terms</span>
            <label className={f.check}>
              <input type="checkbox" checked={unconditional} onChange={(e) => setUnconditional(e.target.checked)} /> Unconditional
            </label>
          </div>
          <div className={`${f.field} ${f.wide}`}>
            <label htmlFor="offer-note">Note (optional)</label>
            <textarea id="offer-note" className={f.textarea} style={{ minHeight: 72 }} value={v.message} onChange={set('message')} maxLength={2000} />
          </div>
        </div>
        <div className={s.offerActions}>
          <button type="submit" className={`${s.btnBlue} ${s.btnSm}`} disabled={busy}>
            {busy ? 'Saving…' : 'Log offer'}
          </button>
          <span className={s.rowSub}>Filed under the buyer&apos;s contact and assigned to you, under review.</span>
          {done ? <span className={s.kvOk} role="status">Offer logged.</span> : null}
          {error ? <p className={s.errorText} role="alert">{error}</p> : null}
        </div>
      </form>
    </details>
  );
}
