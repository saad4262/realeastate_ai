import { NextResponse, type NextRequest } from 'next/server';
import { requireUnsubscribeSecret, verifyContactUnsubscribeToken, verifyUnsubscribeToken, verifyWatchUnsubscribeToken } from '@repo/core/email';
import { pauseAutomationByOwner, verifyAutomationSkillUnsubscribe, verifyAutomationUnsubscribe } from '@repo/core/automation';
import { countTasks } from '@repo/core/tasks';
import { setConsumerSkill } from '@repo/core/consumer-skills';
import { optOutContact } from '@repo/core/template-email';
import { pauseScheduleByOwner } from '@repo/core/schedules';
import { getWebDb } from '../../lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * One-click unsubscribe.
 *
 * ## Why GET changes state here, when it normally must not
 *
 * A GET that mutates is prefetchable, and mail clients do prefetch. That is
 * a real cost and it is accepted deliberately, because the alternative is
 * worse: the Spam Act requires the unsubscribe to work without the recipient
 * taking further steps and without signing in, so a "click here to confirm"
 * page is not compliant. The resolution is that GET performs it and the
 * confirmation page's first control is a one-click undo — a prefetch that
 * pauses an alert is recoverable in one tap, where a non-compliant
 * unsubscribe is not recoverable at all.
 *
 * POST exists for RFC 8058: Gmail and Outlook send it themselves when the
 * message carries `List-Unsubscribe-Post`, and that is the path most people
 * will actually take.
 *
 * ## Why there is no session check
 *
 * The person clicking is in a mail client, possibly on a device that has
 * never signed in. Requiring a login to unsubscribe is exactly what the Act
 * forbids. The token is the authorisation: an HMAC over the schedule and
 * user ids, verified in constant time, that can do one thing and nothing
 * else.
 */

/**
 * A ceiling on accidental volume, not a security control.
 *
 * Said plainly, the way apps/web/app/api/chat/route.ts says it: this is an
 * in-process Map keyed on an IP, so behind several instances the real
 * ceiling multiplies and a determined caller rotates addresses. The token is
 * what actually protects a schedule; this only stops one client hammering
 * the endpoint. § 9 asks for a limiter on every public write and this is it.
 */
const LIMIT = 20;
const WINDOW_MS = 60_000;
const BUCKETS = Symbol.for('@repo/web.unsubscribe-rate-limit');

type Bucket = { count: number; resetAt: number };

function overLimit(request: NextRequest): boolean {
  const g = globalThis as unknown as Record<symbol, Map<string, Bucket> | undefined>;
  const map = (g[BUCKETS] ??= new Map());

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  const now = Date.now();
  const current = map.get(ip);

  if (!current || current.resetAt < now) {
    map.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    if (map.size > 5000) {
      for (const [key, bucket] of map) if (bucket.resetAt < now) map.delete(key);
    }
    return false;
  }

  current.count += 1;
  return current.count > LIMIT;
}

function page(title: string, body: string, status = 200): NextResponse {
  return new NextResponse(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>${title}</title>
  <style>
    body { margin:0; background:#f8fafc; font:400 16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; color:#0f172a; }
    .card { max-width:34rem; margin:12vh auto; background:#fff; border:1px solid #d9d2c5; border-radius:12px; padding:2rem; }
    h1 { font-size:1.35rem; margin:0 0 .5rem; }
    p { color:#5c5c5c; margin:.5rem 0; }
    a.btn { display:inline-block; margin-top:1rem; padding:.7rem 1.2rem; background:#e11d48; color:#ffffff; border-radius:6px; text-decoration:none; font-weight:600; }
    a.plain { color:#5c5c5c; }
  </style>
</head>
<body><div class="card">${body}</div></body>
</html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
}

async function unsubscribe(request: NextRequest): Promise<{ ok: boolean; scheduleId?: string; contact?: boolean; watch?: boolean; task?: boolean; automation?: 'one' | 'all' }> {
  const token = request.nextUrl.searchParams.get('t');
  if (!token) return { ok: false };

  let secret: string;
  try {
    secret = requireUnsubscribeSecret();
  } catch {
    return { ok: false };
  }

  /**
   * A contact's link, from an agency's template email (ADR 0022): opted out
   * of that agency's marketing email, as a dated fact. A different token
   * shape and signing domain from a saved search's — neither reads as the
   * other.
   */
  const contactClaim = verifyContactUnsubscribeToken(token, secret);
  if (contactClaim.ok) {
    const done = await optOutContact(getWebDb(), contactClaim.contactId);
    return { ok: done.ok, contact: true };
  }

  // ADR 0080 C4: Property Monitor's daily email — the token names the buyer; it switches their monitor off.
  const watchClaim = verifyWatchUnsubscribeToken(token, secret);
  if (watchClaim.ok) {
    await setConsumerSkill(getWebDb(), { userId: watchClaim.userId }, 'property_monitor', false);
    return { ok: true, watch: true };
  }

  // ADR 0080 C8: one automation's "Stop this automation" (`a.`), or the whole skill off from the email's one-click (`m.`).
  const oneAutomation = verifyAutomationUnsubscribe(token, secret);
  if (oneAutomation.ok) return { ok: await pauseAutomationByOwner(getWebDb(), oneAutomation.automationId, oneAutomation.userId), automation: 'one' };
  const allAutomation = verifyAutomationSkillUnsubscribe(token, secret);
  if (allAutomation.ok) {
    await setConsumerSkill(getWebDb(), { userId: allAutomation.userId }, 'automation', false);
    return { ok: true, automation: 'all' };
  }

  const claim = verifyUnsubscribeToken(token, secret);
  if (!claim.ok) return { ok: false };

  /**
   * Matched on BOTH ids, not just the schedule.
   *
   * The token carries the pair and the update filters on the pair, so a
   * token cannot pause a schedule that has somehow changed hands.
   */
  const paused = await pauseScheduleByOwner(getWebDb(), claim.scheduleId, claim.userId);
  // A task (ADR 0080, C8) shares the schedule's token; the page names it.
  const task = paused && (await countTasks(getWebDb(), [claim.scheduleId])) > 0;
  return { ok: paused, scheduleId: claim.scheduleId, task };
}

/**
 * The mail provider's one-click. No body, no page — it is a machine.
 *
 * It must answer 200 even when the token is stale: a schedule already paused
 * is the outcome the caller wanted, and a 4xx here makes Gmail hide the
 * unsubscribe control for this sender.
 */
export async function POST(request: NextRequest) {
  if (overLimit(request)) return new NextResponse(null, { status: 429 });
  await unsubscribe(request);
  return new NextResponse(null, { status: 200 });
}

export async function GET(request: NextRequest) {
  if (overLimit(request)) {
    return page('Too many requests', '<h1>Too many requests</h1><p>Try again in a minute.</p>', 429);
  }

  const result = await unsubscribe(request);

  if (!result.ok) {
    return page(
      'Link not recognised',
      `<h1>That link did not work</h1>
       <p>It may have already been used, or the alert may have been deleted.
          You can manage everything that emails you in Scheduled tasks.</p>
       <a class="btn" href="/chat?agent=tasks">Open Scheduled tasks</a>`,
      // 200, not 404. A different status for "already unsubscribed" tells an
      // outsider whether a given token was ever real.
      200,
    );
  }

  if (result.watch) {
    return page(
      'Unsubscribed',
      `<h1>Property Monitor is off</h1>
       <p>You will not get the daily email about the addresses you watch. Your list is kept.</p>
       <p><a class="plain" href="/account/skills">Turn it back on</a> in your Agents whenever you like.</p>
       <a class="btn" href="/account/watching">Open Watching</a>`,
    );
  }

  if (result.automation) {
    return page(
      'Unsubscribed',
      result.automation === 'one'
        ? `<h1>That automation is paused</h1>
       <p>It will not act or email you again until you resume it. What it already did stays on its page.</p>
       <a class="btn" href="/chat?agent=tasks">Open Scheduled tasks</a>`
        : `<h1>Automation is off</h1>
       <p>None of your automations will act or email you. They are kept, paused by the switch.</p>
       <p><a class="plain" href="/account/skills">Turn it back on</a> in your Agents whenever you like.</p>
       <a class="btn" href="/chat?agent=tasks">Open Scheduled tasks</a>`,
    );
  }

  if (result.task) {
    return page(
      'Unsubscribed',
      `<h1>That task is paused</h1>
       <p>It will not run or email you again until you resume it. Its reports are kept.</p>
       <a class="btn" href="/chat?agent=tasks">Open Scheduled tasks</a>`,
    );
  }

  if (result.contact) {
    return page(
      'Unsubscribed',
      `<h1>You are unsubscribed</h1>
       <p>You will not receive marketing email from that agency again. Replies about anything you
          asked them directly are not affected.</p>`,
    );
  }

  return page(
    'Unsubscribed',
    `<h1>You are unsubscribed</h1>
     <p>That saved search is paused and will not email you again.</p>
     <p><a class="plain" href="/chat?agent=tasks">Turn it back on</a> in Scheduled tasks, under Library. It keeps
        its settings, so it takes one click.</p>
     <a class="btn" href="/chat?agent=tasks">Open Scheduled tasks</a>`,
  );
}
