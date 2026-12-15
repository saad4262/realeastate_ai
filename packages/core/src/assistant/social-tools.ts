import type { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { listing, property, socialPost, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { formatAddress } from '../listings/listing-schema';
import { listingScopeFilters } from '../listings/scope';
import { saveSocialDraft } from '../social/posts';
import { resolveHandle } from './handles';
import { propose, type FrozenArgs } from './actions';
import { figuresIn, NOTHING_YET, refused, UNKNOWN_REF } from './write-tools';
import type { draftSocialPostInput, ProposalCard } from './schema';
import type { ToolContext, ToolOutcome } from './tools';

/**
 * ADR 0117: the assistant writes a social post's caption and PROPOSES saving it as a draft. Approve saves a draft in
 * Social posts — nothing more (CLAUDE.md #7): no account, no photo, nothing posted. The person adds the photos and
 * accounts there and presses Publish or Schedule themselves.
 */

const WRITTEN = 'Written with the assistant: read every word and every figure — it is saved as you see it here, and you can change it before posting.';

export async function proposeDraftSocialPost(ctx: ToolContext, input: z.infer<typeof draftSocialPostInput>, label: string): Promise<ToolOutcome> {
  const { actor, db } = ctx;
  if (!actor.agencyId || !can(actor, 'social_post:create', { type: 'social_post', agencyId: actor.agencyId })) return refused('This person may not write social posts.', label);
  let listingId: string | null = null;
  let about = 'Nothing in particular';
  if (input.listing) {
    const id = resolveHandle(ctx.handles, input.listing, 'listing');
    if (!id) return refused(UNKNOWN_REF, label);
    const [row] = await db
      .select({ id: listing.id, unit: property.unit, streetNumber: property.streetNumber, street: property.street, suburb: property.suburb, state: property.state, postcode: property.postcode })
      .from(listing)
      .innerJoin(property, eq(property.id, listing.propertyId))
      .where(and(eq(listing.id, id), ...listingScopeFilters(actor)))
      .limit(1);
    if (!row) return refused('That listing is not one this person works on.', label);
    listingId = row.id;
    about = formatAddress(row);
  }
  const figures = figuresIn(input.caption);
  const card: ProposalCard = {
    title: 'Save a social post draft',
    contact: { id: '', name: '' },
    lines: [
      { label: 'About', value: about },
      { label: 'Status', value: 'Draft — nothing is posted. Open Social posts to add photos and choose accounts, then press Publish.' },
    ],
    text: { label: 'Caption', value: input.caption },
    ...(figures.length ? { figures } : {}),
    notes: [NOTHING_YET, WRITTEN],
  };
  const args: FrozenArgs = { tool: 'draft_social_post', caption: input.caption, listingId };
  return propose(ctx, label, { tool: 'draft_social_post', args, card, contactId: null });
}

/** Approve: `social_post:create` again inside saveSocialDraft; no media and no targets, so no network. */
export async function runDraftSocialPost(tx: Db, actor: Actor, args: Extract<FrozenArgs, { tool: 'draft_social_post' }>): Promise<{ result: Record<string, unknown> }> {
  const { id } = await saveSocialDraft(tx, actor, { caption: args.caption, listingId: args.listingId, aiDrafted: true }, { describe: async () => [] });
  return { result: { socialPostId: id } };
}

/** The read-back: the draft is there and still a draft. */
export async function verifyDraftSocialPost(tx: DbOrTx, result: Record<string, unknown>): Promise<boolean> {
  const [row] = await tx.select({ status: socialPost.status }).from(socialPost).where(eq(socialPost.id, String(result.socialPostId ?? ''))).limit(1);
  return row?.status === 'draft';
}
