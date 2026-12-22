import { describe, expect, it } from 'vitest';
import { agencyAddressSchema, setAgencyAddress, AgencyProfileError } from './profile';
import type { Db } from '@repo/db';

describe('agency address (ADR 0129)', () => {
  it('trims, folds spaces, and treats blank as cleared', () => {
    expect(agencyAddressSchema.parse('  Suite 1,  27 Ringwood St ')).toBe('Suite 1, 27 Ringwood St');
    expect(agencyAddressSchema.parse('   ')).toBeNull();
    expect(agencyAddressSchema.safeParse('x'.repeat(201)).success).toBe(false);
  });

  it('refuses an agent before touching the database', async () => {
    const db = new Proxy({}, { get: () => { throw new Error('database touched'); } }) as unknown as Db;
    const agent = { userId: 'u', agencyId: 'a', membershipRole: 'agent' as const };
    await expect(setAgencyAddress(db, agent, '1 Main St')).rejects.toBeInstanceOf(AgencyProfileError);
  });
});
