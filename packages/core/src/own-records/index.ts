import type { DbOrTx } from '@repo/db';
import type { Actor } from '../permissions';
import { listNotebooks } from '../inspections';
import { loadProfile, profileLine } from '../profile';
import { listWatches } from '../watch';

/**
 * What three agents that used to work only on their own page may tell their owner in a chat (ADR 0122): the addresses
 * they watch and what changed, which homes they keep inspection notes on, and what Personal Property AI has learnt.
 * Lines written here, from SQL; each reader asks `can()`. The notes themselves never reach a model (ADR 0080, C6).
 */
export type OwnRecordsAsk = 'watching' | 'inspection_notes' | 'profile';
export type OwnRecords = { lines: string[]; note: string; page: { href: string; label: string } };

const MAX_LINES = 20;
const day = (d: Date) => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' });

export async function ownRecords(db: DbOrTx, actor: Actor, ask: OwnRecordsAsk): Promise<OwnRecords> {
  if (ask === 'watching') {
    const watches = await listWatches(db, actor);
    return {
      lines: watches.slice(0, MAX_LINES).map((w) => `${w.address} (${w.listingId ? `listing id ${w.listingId}` : `property id ${w.propertyId}`}), watched since ${day(w.since)}${w.events[0] ? `. Latest, ${day(w.events[0].happenedAt)}: ${w.events[0].text}` : '. Nothing has changed since.'}`),
      note: watches.length ? 'To stop watching one, they use the page.' : 'They watch no address yet. Offer to watch one they name.',
      page: { href: '/account/watching', label: 'Open Watching' },
    };
  }
  if (ask === 'inspection_notes') {
    const homes = await listNotebooks(db, actor);
    return {
      lines: homes.slice(0, MAX_LINES).map((h) => `${h.address}, last changed ${day(h.updatedAt)}`),
      note: `${homes.length ? 'These are the homes they keep notes on.' : 'They have no inspection notes yet: notes are added on the page, for a home they choose.'} What is written in them is private and you cannot see it: to read, add or summarise notes, they open the page.`,
      page: { href: '/account/inspections', label: 'Open inspection notes' },
    };
  }
  const profile = await loadProfile(db, actor);
  const line = profile.on ? profileLine(profile.facts) : null;
  return {
    lines: line ? [line] : [],
    note: line ? 'Learnt from their own searches, saved homes and watched addresses. They can change or delete it on the page.' : 'Nothing is learnt yet: it fills in as they search and save homes.',
    page: { href: '/account/profile', label: 'Open your profile' },
  };
}
