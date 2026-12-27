'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import type { AgencyInviteRow } from '@repo/core/team';
import { useToast } from '@/components/toast';
import { copyText } from '@/lib/copy-text';
import s from '@/components/team/stitch-forms.module.css';
import { resendInviteAction, withdrawInviteAction } from './actions';

/** Inlined at build time, so it is safe to read in a client component. */
const AGENT_ORIGIN =
  process.env.NEXT_PUBLIC_AGENT_URL?.replace(/\/$/, '') ?? 'http://agents.lvh.me:3001';

type Row = Omit<AgencyInviteRow, 'expiresAt'> & { expiresAt: string };

/** "2 d 23 h", "5 h 12 m", "4 m" — invites last 72 hours now (ADR 0140), so seconds would only be noise. */
function countdown(msLeft: number): string {
  const minutes = Math.max(0, Math.floor(msLeft / 60_000));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} m`;
  return `${Math.max(1, m)} m`;
}

/**
 * Outstanding invites (ADR 0140), in the Stitch table style: copy the link, send a new one (live or lapsed — the old
 * link stops working), edit the invite in the dossier, or withdraw it.
 */
export function PendingInvites({ invites }: { invites: Row[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>(invites);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  /** Rows whose link the browser refused to copy — shown so it can be selected. */
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => setRows(invites), [invites]);

  // One timer for the whole list; a minute is the countdown's grain.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  if (!rows.length) return null;

  const urlFor = (row: Row) => `${AGENT_ORIGIN}${row.claimPath}`;

  async function copy(row: Row) {
    if (!(await copyText(urlFor(row)))) {
      // Never claim success here — the link is the only way in for that person.
      setRevealedId(row.id);
      toast({ variant: 'error', title: 'Could not reach the clipboard', description: 'The link is shown below — select it and copy it by hand.' });
      return;
    }
    setRevealedId(null);
    setCopiedId(row.id);
    window.setTimeout(() => setCopiedId((c) => (c === row.id ? null : c)), 1600);
    toast({ variant: 'info', title: 'Invite link copied', duration: 2500 });
  }

  /**
   * A resend replaces the token, so the new link is genuinely client state until the next server read — kept in
   * `rows` rather than guessed, because inventing a token would put a dead link on screen.
   */
  function resend(row: Row) {
    setBusyId(row.id);
    startTransition(async () => {
      const result = await resendInviteAction(row.id);
      setBusyId(null);
      if (!result.ok) {
        toast({ variant: 'error', title: 'New link not created', description: result.error });
        return;
      }
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, claimPath: result.claimPath, expiresAt: result.expiresAt, state: 'live' } : r)));
      setRevealedId(null);
      toast(
        result.emailed
          ? { variant: 'success', title: 'New link emailed', description: `We emailed it to ${row.email}. The old link no longer works.` }
          : { variant: 'warning', title: 'New link ready — not emailed', description: `The email did not go. Share the link with ${row.email} yourself — the old one no longer works.` },
      );
    });
  }

  function withdraw(row: Row) {
    if (!window.confirm(`Withdraw ${row.name}’s invite? Their link will stop working.`)) return;
    setBusyId(row.id);
    startTransition(async () => {
      const r = await withdrawInviteAction(row.id);
      setBusyId(null);
      if (!r.ok) {
        toast({ variant: 'error', title: 'Not withdrawn', description: r.error });
        return;
      }
      setRows((prev) => prev.filter((x) => x.id !== row.id));
      toast({ variant: 'info', title: 'Invite withdrawn', duration: 3000 });
      router.refresh();
    });
  }

  return (
    <section className={`${s.root} ${s.invites}`} aria-labelledby="pending-invites-title">
      <div className={s.invitesHead}>
        <h2 id="pending-invites-title" className={s.cardTitle}>
          Pending invites ({rows.length})
        </h2>
        <span className={s.muted}>Only the link itself can accept an invite.</span>
      </div>
      {rows.map((row) => {
        const msLeft = new Date(row.expiresAt).getTime() - now;
        const expired = row.state !== 'live' || msLeft <= 0;
        const busy = busyId === row.id;
        return (
          <div key={row.id} className={s.inviteRow}>
            <div className={s.inviteWho}>
              <div className={s.name}>{row.name}</div>
              <div className={s.muted}>{row.email}</div>
            </div>
            <span className={expired ? s.pillWarn : s.pillOk}>{expired ? 'Link expired' : `Expires in ${countdown(msLeft)}`}</span>
            <div className={s.rowActions}>
              {!expired ? (
                <button type="button" className={s.btn} onClick={() => void copy(row)}>
                  <span className={s.glyph} aria-hidden>
                    content_copy
                  </span>
                  {copiedId === row.id ? 'Copied' : 'Copy link'}
                </button>
              ) : null}
              <button type="button" className={expired ? s.btnPrimary : s.btn} disabled={busy} onClick={() => resend(row)}>
                <span className={s.glyph} aria-hidden>
                  refresh
                </span>
                {busy ? 'Working…' : expired ? 'Send new link' : 'Resend'}
              </button>
              <Link href={`/team?tab=invited&agent=${row.id}`} scroll={false} className={s.btn}>
                <span className={s.glyph} aria-hidden>
                  edit
                </span>
                Edit
              </Link>
              <button type="button" className={s.btnDanger} disabled={busy} onClick={() => withdraw(row)}>
                Withdraw
              </button>
            </div>
            {revealedId === row.id ? (
              <input className={s.link} style={{ flex: '1 1 100%' }} readOnly value={urlFor(row)} onFocus={(e) => e.currentTarget.select()} autoFocus aria-label={`Invite link for ${row.name}`} />
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
