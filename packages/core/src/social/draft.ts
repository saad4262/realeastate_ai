import { and, eq } from 'drizzle-orm';
import { listing, property, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { capUsd, checkAiBudget } from '../ai-budget';
import { adFacts } from '../listings/facts';
import { formatAddress, propertyTypeLabel } from '../listings/listing-schema';
import { listingScopeFilters } from '../listings/scope';
import { bracketUnsupported } from '../mail/reply-assist';
import { holderOf, isSkillOn } from '../skill-switches/switches';
import { skillOffMessage } from '../skill-switches/catalog';
import { PLATFORM_LABEL, type SocialPostPlatform } from './post-schema';
import { SocialError } from './pages';

/**
 * ADR 0117: "Draft with AI" in the post composer. The model writes a caption from facts read here, in SQL (#4: it
 * never makes a number; any figure in its answer that the facts and the person's note do not give becomes
 * "[check this figure]"). It is a DRAFT (#7): it lands in the composer's text box, and nothing is posted until a
 * person presses Publish or Schedule. Gated by the AI listing copy skill — a caption is the listing's marketing copy —
 * and an agency's daily AI budget for it.
 */

export const SOCIAL_CAPTION_FEATURE = 'social:caption';
export const MAX_CAPTION_INSTRUCTION = 300;

export type CaptionDrafter = (input: { facts: string[]; platforms: string[]; instruction: string | null; agencyId: string; userId: string }) => Promise<{ caption: string }>;

const money = (n: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(n);

/** The listing's facts as lines for the model, all from SQL, as its ad states them. */
async function listingFacts(db: Db, actor: Actor, listingId: string): Promise<string[]> {
  const [l] = await db
    .select({
      channel: listing.channel,
      status: listing.status,
      headline: listing.headline,
      description: listing.description,
      priceDisplay: listing.priceDisplay,
      rentPw: listing.rentPw,
      unit: property.unit,
      streetNumber: property.streetNumber,
      street: property.street,
      suburb: property.suburb,
      state: property.state,
      postcode: property.postcode,
      ...adFacts,
    })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(eq(listing.id, listingId), ...listingScopeFilters(actor)))
    .limit(1);
  if (!l) throw new SocialError('not_found', 'That listing is not one you work on');
  return [
    `Address: ${formatAddress(l)}`,
    `For: ${l.channel === 'rent' ? 'lease' : 'sale'}`,
    l.propertyType ? `Type: ${propertyTypeLabel(l.propertyType)}` : null,
    l.bedrooms !== null ? `Bedrooms: ${l.bedrooms}` : null,
    l.bathrooms !== null ? `Bathrooms: ${Number(l.bathrooms)}` : null,
    l.carSpaces !== null ? `Car spaces: ${l.carSpaces}` : null,
    l.landAreaSqm !== null ? `Land: ${Number(l.landAreaSqm)} m²` : null,
    l.channel === 'rent' ? (l.rentPw !== null ? `Rent: ${money(Number(l.rentPw))} per week` : null) : l.priceDisplay ? `Price as advertised: ${l.priceDisplay}` : null,
    l.headline ? `Headline: ${l.headline}` : null,
    l.description ? `Description: ${l.description.slice(0, 1500)}` : null,
  ].filter((x): x is string => Boolean(x));
}

export async function draftSocialCaption(
  db: Db,
  actor: Actor,
  input: { listingId?: string | null; platforms: readonly SocialPostPlatform[]; instruction?: string | null },
  drafter: CaptionDrafter | null,
  opts: { env?: NodeJS.ProcessEnv; now?: Date } = {},
): Promise<{ caption: string; bracketed: number }> {
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'social_post:create', { type: 'social_post', agencyId })) throw new SocialError('forbidden', 'You may not write social posts');
  if (!drafter) throw new SocialError('unavailable', 'The AI is not set up on this server.');
  if (!(await isSkillOn(db, actor, 'ai_listing_copy'))) throw new SocialError('forbidden', skillOffMessage('ai_listing_copy', holderOf(actor.membershipRole)));
  const instruction = input.instruction?.trim().slice(0, MAX_CAPTION_INSTRUCTION) || null;
  const facts = input.listingId ? await listingFacts(db, actor, input.listingId) : [];
  if (!facts.length && !instruction) throw new SocialError('forbidden', 'Choose a listing, or say what the post is about.');
  const env = opts.env ?? process.env;
  const budget = await checkAiBudget(db, { now: opts.now ?? new Date(), env, agency: { id: agencyId, features: [SOCIAL_CAPTION_FEATURE], capUsd: capUsd(env.SOCIAL_AI_DAILY_BUDGET_USD_PER_AGENCY, 2) } });
  if (!budget.allowed) throw new SocialError('unavailable', 'Today’s AI budget is used up. Try again tomorrow, or write it yourself.');

  let raw: { caption: string };
  try {
    raw = await drafter({ facts, platforms: input.platforms.map((p) => PLATFORM_LABEL[p]), instruction, agencyId, userId: actor.userId });
  } catch (err) {
    console.error('[social] caption draft failed', err instanceof Error ? err.message : err);
    throw new SocialError('unavailable', 'The caption could not be drafted. Try again, or write it yourself.');
  }
  const caption = bracketUnsupported(raw.caption.trim().slice(0, 2200), [...facts, instruction ?? '']);
  return { caption, bracketed: (caption.match(/\[check this figure\]/g) ?? []).length };
}
