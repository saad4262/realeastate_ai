'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { listDashboards } from '@repo/core/dashboards';
import { editProposedEmail, HUB_PINS_COOKIE, HubError, parseHubPins, pauseHubAgent, resolveHubSignal } from '@repo/core/live-hub';
import { getConsoleDb } from './db';
import { loadActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/**
 * LIVE HUB's own writes (ADR 0130). Approve, reject, cancel and Done / Dismiss are the assistant's and the
 * opportunities' existing actions; these are the two the hub adds. The actor is rebuilt from the session; core asks
 * can() and narrows every change to what this person may touch — the browser supplies only ids and text.
 */

type Result = { ok: true } | { ok: false; error: string };

/** Both consoles' hubs (and AI Agents, which shows the same cards): every page there is drawn per request. */
function revalidateHubs() {
  revalidatePath('/live-hub', 'layout');
  revalidatePath('/my-live-hub', 'layout');
}

async function actor() {
  const loaded = await loadActor(await requireActionUserId());
  if (!loaded) throw new HubError('forbidden', 'Database is not configured.');
  return loaded;
}

function failure(err: unknown, fallback: string): Result {
  if (err instanceof HubError) return { ok: false, error: err.message };
  console.error('[live-hub] action failed', err instanceof Error ? err.message : err);
  return { ok: false, error: fallback };
}

/** Change an email card's subject and body while it waits for its author's Approve. */
export async function editProposedEmailAction(id: string, subject: string, body: string): Promise<Result> {
  try {
    await editProposedEmail(getConsoleDb(), await actor(), String(id), { subject: String(subject ?? ''), body: String(body ?? '') });
    revalidateHubs();
    return { ok: true };
  } catch (err) {
    return failure(err, 'The draft could not be saved. Try again.');
  }
}

/** Done or Dismiss on one of this week's interest signals (ADR 0130 §7): kept for this person, this week. */
export async function resolveHubSignalAction(id: string, status: 'done' | 'dismissed'): Promise<Result> {
  try {
    await resolveHubSignal(getConsoleDb(), await actor(), String(id), status === 'done' ? 'done' : 'dismissed');
    revalidateHubs();
    return { ok: true };
  } catch (err) {
    return failure(err, 'That could not be saved. Try again.');
  }
}

/** Switch off every skill of one of the six agents (resuming is skill by skill, on Skills). */
export async function pauseHubAgentAction(key: string): Promise<Result> {
  try {
    await pauseHubAgent(getConsoleDb(), await actor(), String(key));
    revalidateHubs();
    revalidatePath('/skills');
    revalidatePath('/my-skills');
    return { ok: true };
  } catch (err) {
    return failure(err, 'The agent could not be paused. Try again.');
  }
}

/**
 * Shortlist: which dashboards the hub's Home shows. Kept for this browser in a cookie; only dashboards this person
 * may open are kept (core's listDashboards), so a pin never shows anything can() did not allow.
 */
export async function setHubPinsAction(ids: string[], surface: 'agency' | 'agent'): Promise<Result> {
  try {
    const a = await actor();
    const open = new Set((await listDashboards(getConsoleDb(), a)).map((d) => d.id.toLowerCase()));
    const pins = parseHubPins((Array.isArray(ids) ? ids : []).map(String).join(',')).filter((id) => open.has(id));
    const jar = await cookies();
    // One shortlist per console: the cookie lives under that console's hub.
    const path = surface === 'agent' ? '/my-live-hub' : '/live-hub';
    if (pins.length) jar.set(HUB_PINS_COOKIE, pins.join(','), { path, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 365 });
    else jar.delete({ name: HUB_PINS_COOKIE, path });
    revalidateHubs();
    return { ok: true };
  } catch (err) {
    return failure(err, 'The shortlist could not be saved. Try again.');
  }
}
