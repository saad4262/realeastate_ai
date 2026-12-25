import type { HubApproval, HubRecommendation } from '@repo/core/live-hub';
import { hubHref, type HubSurface } from './paths';
import type { ApprovalItem } from './approvals';
import type { RecommendationItem } from './recommendations';

/**
 * Server → island shapes for LIVE HUB. Only what the rows and dialogs show crosses to the browser: no
 * contact ids beyond the links they open, no frozen recipient emails.
 */

export function toApprovalItem(a: HubApproval): ApprovalItem {
  const people = a.card.people ?? null;
  return {
    id: a.id,
    status: a.status,
    decidedAt: a.decidedAt,
    finishedAt: a.finishedAt,
    runAt: a.runAt,
    error: a.error,
    tool: a.tool,
    agent: a.agent,
    origin: a.origin,
    title: a.title,
    contactName: a.card.contact?.name || null,
    lines: a.card.lines,
    text: a.card.text ?? null,
    notes: a.card.notes,
    figures: a.card.figures ?? [],
    recipients: people ? people.filter((p) => p.willReceive).length : null,
    createdAt: a.createdAt,
    expiresAt: a.expiresAt,
    editable: a.editable,
  };
}

export function toRecommendationItem(o: HubRecommendation, surface: HubSurface): RecommendationItem {
  // A matched listing is live, so its public page opens for anyone — unlike the console's listing editor.
  const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://web.lvh.me:3000';
  const openHref = o.openPath
    ? o.openPath
    : o.threadId
    ? o.contactId
      ? `/customers/${o.contactId}?tab=emails&thread=${o.threadId}`
      : `/inbox?thread=${o.threadId}`
    : o.contactId
      ? `/customers/${o.contactId}${o.kind === 'buyer_match' ? '?tab=requirements' : o.source === 'signal' ? (o.kind.startsWith('social_') ? '?tab=messages' : '?tab=activity') : ''}`
      : null;
  return {
    id: o.id,
    agent: o.agent,
    priority: o.priority,
    label: o.label,
    title: o.title,
    detail: o.detail,
    contactName: o.contactName,
    openHref: openHref && hubHref(surface, openHref),
    askHref: hubHref(surface, `/overview?${new URLSearchParams({ ...(o.contactId ? { contact: o.contactId } : {}), ask: o.ask }).toString()}`),
    listingHref: o.kind === 'buyer_match' && o.listingId ? `${webUrl}/listing/${o.listingId}` : null,
    createdAt: o.createdAt,
  };
}
