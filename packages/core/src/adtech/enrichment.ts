import { z } from 'zod';

/**
 * ADR 0116: one door for Australian property data (CoreLogic, PriceFinder) — the interface, not a vendor. A provider
 * answers for an address with facts it holds; every figure is the provider's, checked for shape here, never made by a
 * model (#4) and never parsed from words at query time (#6). Licensed data is per agency, so a caller keys anything
 * it keeps by agency.
 * shortcut: no vendor is wired — each needs its own contract and API keys. `corelogic` / `pricefinder` name the slot
 * and say they are not set up; add the adapter beside this file when a contract exists, keeping this shape.
 */

export type AddressQuery = { unit?: string | null; streetNumber: string; street: string; suburb: string; state: string; postcode: string };

const money = z.number().int().positive().max(200_000_000);
export const propertyFactsSchema = z.object({
  provider: z.string().min(1).max(40),
  /** The provider's own estimate range and its middle, in whole dollars; absent when it gives none. */
  estimate: z.object({ low: money, mid: money, high: money, confidence: z.enum(['high', 'medium', 'low']).nullable() }).refine((e) => e.low <= e.mid && e.mid <= e.high, 'low ≤ mid ≤ high').nullable(),
  lastSale: z.object({ price: money, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).nullable(),
  bedrooms: z.number().int().min(0).max(50).nullable(),
  bathrooms: z.number().int().min(0).max(50).nullable(),
  carSpaces: z.number().int().min(0).max(50).nullable(),
  landSizeSqm: z.number().positive().max(100_000_000).nullable(),
  yearBuilt: z.number().int().min(1788).max(2100).nullable(),
  fetchedAt: z.date(),
});
export type PropertyFacts = z.infer<typeof propertyFactsSchema>;

export interface PropertyDataProvider {
  readonly name: string;
  /** The facts for one address, or null when the provider does not know it. Throws when it cannot be asked. */
  lookup(address: AddressQuery): Promise<PropertyFacts | null>;
}

export class PropertyDataError extends Error {
  constructor(readonly code: 'not_configured' | 'invalid_answer', message: string) {
    super(message);
    this.name = 'PropertyDataError';
  }
}

/** A provider's answer, held to the shape: a wrong field is an error, never a guess. */
export function checkedFacts(raw: unknown): PropertyFacts {
  const parsed = propertyFactsSchema.safeParse(raw);
  if (!parsed.success) throw new PropertyDataError('invalid_answer', `The property data provider sent back something unexpected (${parsed.error.issues[0]?.path.join('.') ?? 'shape'})`);
  return parsed.data;
}

const notSetUp = (name: string): PropertyDataProvider => ({
  name,
  lookup: async () => {
    throw new PropertyDataError('not_configured', `${name} is not set up on this server: it needs the agency's contract and API access`);
  },
});

/** `PROPERTY_DATA_PROVIDER`: `corelogic` or `pricefinder` (named, not yet wired); unset: none. */
export function propertyDataProviderFromEnv(env: NodeJS.ProcessEnv = process.env): PropertyDataProvider | null {
  const name = env.PROPERTY_DATA_PROVIDER?.trim().toLowerCase();
  if (!name) return null;
  if (name === 'corelogic' || name === 'pricefinder') return notSetUp(name);
  throw new PropertyDataError('not_configured', `PROPERTY_DATA_PROVIDER=${name} is not known (corelogic or pricefinder)`);
}

/** A provider from fixed answers, keyed by "number street suburb", for tests and a demo. Its answers pass the same check. */
export function fixedPropertyData(answers: Record<string, unknown>): PropertyDataProvider {
  const key = (a: AddressQuery) => `${a.unit ? `${a.unit}/` : ''}${a.streetNumber} ${a.street} ${a.suburb}`.toLowerCase();
  return { name: 'fixed', lookup: async (a) => (answers[key(a)] === undefined ? null : checkedFacts(answers[key(a)])) };
}
