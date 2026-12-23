'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { AI_AGENT_FAVS_COOKIE, aiAgent, parseAgentFavourites, toggleAgentFavourite } from '@repo/core/ai-agents/catalog';
import { requireActionUserId } from './auth-account';

/**
 * A heart on an AI agent (ADR 0132): a display choice in this browser, kept in a cookie — never a permission. The
 * sidebar and the directory only ever show agents this person may see, whatever the cookie says. Signed-in only.
 */
export async function setAgentFavouriteAction(key: string, favourite: boolean): Promise<{ ok: true; favourites: string[] } | { ok: false; error: string }> {
  await requireActionUserId();
  if (!aiAgent(String(key))) return { ok: false, error: 'That is not an AI agent.' };
  const jar = await cookies();
  const next = toggleAgentFavourite(parseAgentFavourites(jar.get(AI_AGENT_FAVS_COOKIE)?.value), String(key), Boolean(favourite));
  if (next.length) {
    jar.set(AI_AGENT_FAVS_COOKIE, next.join(','), { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 365 });
  } else {
    jar.delete({ name: AI_AGENT_FAVS_COOKIE, path: '/' });
  }
  // The sidebar's My Agents is in the shell, above every page.
  revalidatePath('/', 'layout');
  return { ok: true, favourites: next };
}
