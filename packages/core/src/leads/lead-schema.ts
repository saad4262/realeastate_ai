import { z } from 'zod';

/**
 * What a visitor may send when they enquire about a listing.
 *
 * Note what is NOT here: listingId is taken from the page, agencyId is looked
 * up from that listing on the server, and status, kind, assignedTo and
 * aiSummary are not the browser's business at all. An enquiry form that
 * accepted an agencyId would let anyone file a lead into any agency's inbox.
 */
export const enquiryInputSchema = z.object({
  name: z.string().trim().min(2, 'Please give a name').max(120),
  email: z.string().trim().email('That does not look like an email address').max(200),
  /**
   * Optional, and deliberately not validated into a shape. Australian numbers
   * are written a dozen ways — 0412 884 920, +61 412 884 920, (03) 5941 1234 —
   * and a regex that refuses a real number a buyer typed correctly costs an
   * agency a lead. Length is the only thing worth enforcing.
   */
  phone: z.string().trim().max(40).optional(),
  message: z.string().trim().min(10, 'Tell the agent a little more').max(2000),
});

export type EnquiryInput = z.infer<typeof enquiryInputSchema>;

export type EnquiryResult =
  | { ok: true }
  | { ok: false; error: string; field?: keyof EnquiryInput };

/**
 * An enquiry or an appraisal request sent from an agent's or agency's card (DETAIL-PAGES-PLAN step 5).
 * A lead is anchored to a property, so the visitor names theirs: the home to appraise, or the one the enquiry is about.
 * Who receives it is never in here: the agent or agency comes from the card the visitor pressed, checked on the server.
 */
export const agentLeadInputSchema = enquiryInputSchema.extend({
  kind: z.enum(['enquiry', 'appraisal']),
  unit: z.string().trim().max(32).optional(),
  streetNumber: z.string().trim().min(1, 'The street number').max(32),
  street: z.string().trim().min(2, 'The street').max(200),
  suburb: z.string().trim().min(2, 'The suburb').max(120),
  state: z.enum(['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'], { message: 'The state' }),
  postcode: z.string().trim().regex(/^\d{4}$/, 'A four-digit postcode'),
});

export type AgentLeadInput = z.infer<typeof agentLeadInputSchema>;
export type AgentLeadResult = { ok: true } | { ok: false; error: string; field?: keyof AgentLeadInput };
