import { listThreads, type ChatOwner, type ThreadSummary } from '@repo/core/chat';
import { CONSUMER_SKILLS, consumerSkill, listConsumerSkillFavourites, listConsumerSkills, SCHEDULING_SKILLS, type ConsumerSkill } from '@repo/core/consumer-skills';
import type { SidebarAccount, SidebarData, SidebarThread } from '../components/sidebar';
import { getWebDb } from './db';
import { looksSignedIn, verifiedWebUserForAction, type WebUser } from './session';
import { cookieVisitorId } from './visitor';

/** Whose chats this request is about: the account's, or, signed out, this browser's visitor cookie's (ADR 0112). */
export async function chatOwner(user: WebUser | null): Promise<ChatOwner | null> {
  if (user) return { userId: user.id };
  const visitorId = await cookieVisitorId();
  return visitorId ? { visitorId } : null;
}

/** The same for a sidebar action: it can be pressed on `/home`, outside the middleware, so the session is verified here. */
export const currentChatOwner = async () => chatOwner((await looksSignedIn()) ? await verifiedWebUserForAction() : null);

/**
 * What the site's sidebar shows for whoever is looking: their name, three agents and their searches.
 * Three reads, together: the thread list (for the account, or this browser's visitor cookie, ADR 0112)
 * and, signed in, the buyer's agent switches and hearts.
 */
export async function loadSidebar(user: WebUser | null): Promise<SidebarData> {
  const db = getWebDb();
  const owner = await chatOwner(user);
  const [threads, skills, favourites] = await Promise.all([
    owner ? listThreads(db, owner) : [],
    user ? listConsumerSkills(db, { userId: user.id }) : null,
    user ? listConsumerSkillFavourites(db, { userId: user.id }) : undefined,
  ]);
  return {
    signedIn: Boolean(user),
    unsure: !user && (await looksSignedIn()),
    account: sidebarAccount(user),
    agents: myAgents(skills, threads, favourites),
    threads: threads.map(sidebarThread),
  };
}

/** A past chat's row, with whose it was: every chat is in Searches, so an agent's says so (ADR 0115). */
export function sidebarThread(t: ThreadSummary): SidebarThread {
  const tag = t.agentKey && !SCHEDULING_SKILLS.has(t.agentKey) ? consumerSkill(t.agentKey).name : t.agentKey || t.scheduleId ? 'Scheduled' : null;
  return { id: t.id, title: t.title, tag, lastMessageAt: t.lastMessageAt.toISOString() };
}

/** Skills that ARE the chat, or Scheduled tasks above it, so listing them as an agent would say nothing. */
const NOT_AN_AGENT: ReadonlySet<string> = new Set(['buyer_assistant', 'property_search', ...SCHEDULING_SKILLS]);

/**
 * The agents that are running — the sidebar's "My agents" and the box's "/" menu: the hearted ones first, then by the
 * newest chat opened with each, then the ones the buyer switched on themselves, then the rest in catalog order.
 * Signed out, the catalog's that need no account.
 */
export function myAgents(
  skills: (ConsumerSkill & { on: boolean; changedAt: Date | null })[] | null,
  threads: readonly { agentKey: string | null }[] = [],
  favourites: ReadonlySet<string> = new Set(),
) {
  const pool = skills
    ? skills
        .filter((s) => s.on && !NOT_AN_AGENT.has(s.key))
        .sort((a, b) => Number(Boolean(b.changedAt)) - Number(Boolean(a.changedAt)))
    : CONSUMER_SKILLS.filter((s) => s.status !== 'planned' && !s.account && !NOT_AN_AGENT.has(s.key));
  // Threads arrive newest first, so the index of an agent's first chat is how recently it was used.
  const lastUsed = (key: string) => {
    const i = threads.findIndex((t) => t.agentKey === key);
    return i === -1 ? threads.length : i;
  };
  return [...pool]
    .sort((a, b) => Number(favourites.has(b.key)) - Number(favourites.has(a.key)) || lastUsed(a.key) - lastUsed(b.key))
    .map((s) => ({ key: s.key, name: s.name }));
}

/** The name given at sign-up, or null when the label is only the email's local part. */
function givenName(user: { email: string | null; label: string | null }): string | null {
  const label = user.label?.trim();
  if (!label || label === user.email?.split('@')[0]) return null;
  return label;
}

function displayName(user: { email: string | null; label: string | null }): string {
  return givenName(user) ?? user.label ?? user.email ?? 'Your account';
}

/** "Wahid Najibi" → "Wahid", for the greeting. */
function firstName(user: { email: string | null; label: string | null }): string | null {
  return givenName(user)?.split(/\s+/)[0] ?? null;
}

export function sidebarAccount(user: WebUser | null): SidebarAccount | null {
  return user ? { name: displayName(user), firstName: firstName(user), email: user.email ?? '' } : null;
}
