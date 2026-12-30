import { z } from 'zod';
import { auStateSchema } from '@repo/core/listings/schema';

/** The home page's Address tab, as /address and /property/unlisted read it (ADR 0099). */
export const addressSchema = z.object({
  unit: z.string().trim().max(20).optional(),
  number: z.string().trim().max(20).optional(),
  street: z.string().trim().max(120).optional(),
  suburb: z.string().trim().min(1).max(120).optional(),
  state: auStateSchema.optional(),
  postcode: z.string().trim().regex(/^\d{3,4}$/).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export type AddressParams = z.infer<typeof addressSchema>;

/** Empty values dropped and the state upper-cased, as the picker may send either. Invalid input reads as no address. */
export function parseAddress(entries: Iterable<[string, string]>): AddressParams {
  const raw = Object.fromEntries([...entries].filter(([, v]) => v.trim() !== ''));
  const parsed = addressSchema.safeParse({ ...raw, state: raw.state?.toUpperCase() });
  return parsed.success ? parsed.data : {};
}
