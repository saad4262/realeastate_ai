import type { Actor } from '@repo/core/permissions';
import { agencyTimeZone } from '@repo/core/widgets';
import { getConsoleDb } from '@/lib/db';

/** The agency's clock, for every time the hub prints. */
export async function hubTimeZone(actor: Actor): Promise<string> {
  return actor.agencyId ? agencyTimeZone(getConsoleDb(), actor.agencyId) : 'Australia/Melbourne';
}

export const AUDIENCE_SHORT = { private: 'Only you', admins: 'Admins', agency: 'Agency' } as const;
