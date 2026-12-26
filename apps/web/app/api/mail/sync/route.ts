import { NextResponse, after } from 'next/server';
import { customerMailStamp, pullReceivedMail } from '@repo/core/mail';
import { withLowPriority } from '@repo/core/http/shed';
import { ensureConsumerAccount } from '../../../../lib/account';
import { getWebDb } from '../../../../lib/db';

/**
 * A buyer's open messages ask "anything new?" here every few seconds (ADR 0035, instant delivery): what they can
 * already see as a stamp, plus a pull from Resend as the backstop for a missed webhook.
 *
 * A POST route, never a Server Action (P1-2): the router runs actions in its own queue, and a click while a polled
 * action was in flight emptied its cache — the console's LiveRefresh found this on 2026-10-16.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Pull new mail at most once a gap per instance — the console's sync, same throttle idea. */
const LAST_PULL = ((globalThis as { __webMailPull?: { at: number } }).__webMailPull ??= { at: 0 });

async function sync() {
  const who = await ensureConsumerAccount();
  if (!who) return reply({ stored: 0, stamp: '' });
  const stamp = await customerMailStamp(getWebDb(), { userId: who.id, email: who.email ?? '' }).catch(() => '');
  // Once a minute with the webhook set up, every 10 s without it.
  const gap = process.env.RESEND_WEBHOOK_SECRET?.trim() ? 60_000 : 10_000;
  if (Date.now() - LAST_PULL.at < gap) return reply({ stored: 0, stamp });
  LAST_PULL.at = Date.now();
  const result = await pullReceivedMail({ db: getWebDb });
  if (!result.ok) return reply({ stored: 0, stamp });
  if (result.followUp) after(result.followUp);
  return reply({ stored: result.stored, stamp });
}

const reply = (body: { stored: number; stamp: string }) => NextResponse.json(body, { headers: { 'cache-control': 'no-store' } });

/** Low priority (ADR 0098): answers 503 at once when this process's polls already hold their share of the pool. */
export function POST() {
  return withLowPriority(sync);
}
