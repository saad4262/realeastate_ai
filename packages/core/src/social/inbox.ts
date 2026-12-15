import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { contact, socialIdentity, socialMessage, socialPage, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import type { ReadableContact } from '../contacts/get-contact';
import { SocialError } from './pages';
import type { SocialEvent } from './webhook';

/**
 * The agency's social inbox (ADR 0115): what people send its own Pages, stored from Meta's webhook, read by owners and
 * admins (`social:read`), and — once a person tied a sender to a contact — on that contact for anyone who may read it.
 * A sender is never tied by a matching name.
 */

export const SOCIAL_INTENTS = ['selling', 'buying', 'renting', 'other'] as const;
export type SocialIntent = (typeof SOCIAL_INTENTS)[number];

/**
 * Store a webhook's events. The agency comes from the connected Page the event was sent to — never from the body —
 * and an event for a Page no agency connected is dropped. A retried delivery is the same row (unique external id).
 * One transaction per delivery.
 */
export async function ingestSocialEvents(db: Db, events: readonly SocialEvent[]): Promise<{ stored: number; unknownPage: number }> {
  if (!events.length) return { stored: 0, unknownPage: 0 };
  return db.transaction(async (tx) => {
    let stored = 0;
    let unknownPage = 0;
    for (const e of events) {
      const [page] = await tx.select({ id: socialPage.id, agencyId: socialPage.agencyId }).from(socialPage).where(and(eq(socialPage.platform, e.platform), eq(socialPage.externalId, e.accountId), isNull(socialPage.ownerUserId))).limit(1);
      if (!page) {
        unknownPage++;
        continue;
      }
      const [who] = await tx
        .insert(socialIdentity)
        .values({ agencyId: page.agencyId, platform: e.platform, externalUserId: e.senderId, displayName: e.senderName })
        .onConflictDoUpdate({
          target: [socialIdentity.agencyId, socialIdentity.platform, socialIdentity.externalUserId],
          // A name we learn later fills in; a known name is never blanked.
          set: { displayName: sql`coalesce(excluded.display_name, ${socialIdentity.displayName})`, updatedAt: sql`now()` },
        })
        .returning({ id: socialIdentity.id });
      const rows = await tx
        .insert(socialMessage)
        .values({ agencyId: page.agencyId, socialPageId: page.id, identityId: who!.id, platform: e.platform, kind: e.kind, externalId: e.externalId, text: e.text, sentAt: e.sentAt })
        .onConflictDoNothing({ target: [socialMessage.platform, socialMessage.externalId] })
        .returning({ id: socialMessage.id });
      stored += rows.length;
    }
    return { stored, unknownPage };
  });
}

export type SocialMessageRow = {
  id: string;
  platform: 'facebook' | 'instagram';
  kind: 'dm' | 'comment';
  text: string;
  sentAt: Date;
  intent: SocialIntent | null;
  intentStatus: string | null;
  pageName: string;
  identityId: string;
  senderName: string | null;
  contactId: string | null;
  contactName: string | null;
};

const ROW = {
  id: socialMessage.id,
  platform: socialMessage.platform,
  kind: socialMessage.kind,
  text: socialMessage.text,
  sentAt: socialMessage.sentAt,
  intent: socialMessage.intent,
  intentStatus: socialMessage.intentStatus,
  pageName: socialPage.name,
  identityId: socialIdentity.id,
  senderName: socialIdentity.displayName,
  contactId: socialIdentity.contactId,
  contactName: contact.name,
};

/** The newest messages to the agency's Pages, optionally one intent, 50 a page. Owners and admins; one statement. */
export async function listSocialMessages(db: Db, actor: Actor, opts: { intent?: SocialIntent | null; before?: Date | null; limit?: number } = {}): Promise<SocialMessageRow[]> {
  if (!actor.agencyId || !can(actor, 'social:read', { type: 'social', agencyId: actor.agencyId })) throw new SocialError('forbidden', 'Only an owner or admin reads the agency’s social inbox');
  const rows = await db
    .select(ROW)
    .from(socialMessage)
    .innerJoin(socialPage, eq(socialPage.id, socialMessage.socialPageId))
    .innerJoin(socialIdentity, eq(socialIdentity.id, socialMessage.identityId))
    .leftJoin(contact, eq(contact.id, socialIdentity.contactId))
    .where(and(
      eq(socialMessage.agencyId, actor.agencyId),
      opts.intent ? eq(socialMessage.intent, opts.intent) : undefined,
      opts.before ? lt(socialMessage.sentAt, opts.before) : undefined,
    ))
    .orderBy(desc(socialMessage.sentAt))
    .limit(Math.min(Math.max(opts.limit ?? 50, 1), 200));
  return rows as SocialMessageRow[];
}

/** A contact's messages to the agency's Pages, for whoever may read the contact (the caller loaded it as them). */
export async function listContactSocialMessages(db: Db, c: ReadableContact, limit = 50): Promise<SocialMessageRow[]> {
  const rows = await db
    .select(ROW)
    .from(socialMessage)
    .innerJoin(socialPage, eq(socialPage.id, socialMessage.socialPageId))
    .innerJoin(socialIdentity, eq(socialIdentity.id, socialMessage.identityId))
    .leftJoin(contact, eq(contact.id, socialIdentity.contactId))
    .where(and(eq(socialIdentity.contactId, c.id), eq(socialMessage.agencyId, c.agencyId)))
    .orderBy(desc(socialMessage.sentAt))
    .limit(Math.min(Math.max(limit, 1), 200));
  return rows as SocialMessageRow[];
}

/**
 * Tie a sender to a contact the person chose (by the contact's email, in this agency), or untie it (`email` null).
 * Owners and admins. A merged-away or another agency's contact is not found.
 */
export async function linkSocialIdentity(db: DbOrTx, actor: Actor, identityId: string, email: string | null): Promise<{ contactId: string | null; contactName: string | null }> {
  if (!actor.agencyId || !can(actor, 'social:read', { type: 'social', agencyId: actor.agencyId })) throw new SocialError('forbidden', 'Only an owner or admin ties a sender to a contact');
  if (!/^[0-9a-f-]{36}$/i.test(identityId)) throw new SocialError('not_found', 'That sender was not found');
  let target: { id: string; name: string } | null = null;
  if (email) {
    const [c] = await db
      .select({ id: contact.id, name: contact.name })
      .from(contact)
      .where(and(eq(contact.agencyId, actor.agencyId), sql`lower(${contact.email}) = lower(${email.trim()})`, isNull(contact.mergedIntoId)))
      .limit(1);
    if (!c) throw new SocialError('not_found', 'No contact in this agency has that email');
    target = c;
  }
  const done = await db
    .update(socialIdentity)
    .set({ contactId: target?.id ?? null, linkedBy: target ? actor.userId : null, updatedAt: new Date() })
    .where(and(eq(socialIdentity.id, identityId), eq(socialIdentity.agencyId, actor.agencyId)))
    .returning({ id: socialIdentity.id });
  if (!done.length) throw new SocialError('not_found', 'That sender was not found');
  return { contactId: target?.id ?? null, contactName: target?.name ?? null };
}
