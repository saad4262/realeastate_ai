import { describe, expect, it } from 'vitest';
import { agencyHostBase } from '@repo/auth/agency-host';
import { agencyDoor } from './agency-door';

const base = agencyHostBase('https://findoraaus.com.au');
const member = (slug: string, ready: boolean) => ({
  actor: { userId: 'u1', agencyId: 'ag-a', membershipRole: 'agent' as const },
  blocked: null,
  agencySlug: slug,
  agencyHostReady: ready,
});
const none = { actor: { userId: 'u2' }, blocked: null, agencySlug: null, agencyHostReady: false };

describe('agencyDoor (ADR 0113: the host is a door, never a key)', () => {
  it('opens for a member at their own agency host, with nowhere to send them', () => {
    expect(agencyDoor(member('abdul', true), 'abdul', base)).toEqual({ open: true, ownAgencyOrigin: null });
  });

  it('shuts at another agency host — and sends them home only once home is up', () => {
    expect(agencyDoor(member('abdul', true), 'bondi', base)).toEqual({ open: false, blocked: 'wrong_agency', ownAgencyOrigin: 'https://abdul.findoraaus.com.au' });
    expect(agencyDoor(member('abdul', false), 'bondi', base)).toEqual({ open: false, blocked: 'wrong_agency', ownAgencyOrigin: null });
  });

  it('shuts an account with no agency at an agency host (wrong door, not "register here")', () => {
    expect(agencyDoor(none, 'abdul', base)).toEqual({ open: false, blocked: 'wrong_agency', ownAgencyOrigin: null });
    // On agents.* / agency.* it is the old answer: no block, so the gate offers /get-started.
    expect(agencyDoor(none, null, base)).toEqual({ open: false, blocked: null, ownAgencyOrigin: null });
  });

  it('tells a platform block before a wrong door', () => {
    expect(agencyDoor({ ...none, blocked: 'agency_suspended' }, 'abdul', base)).toMatchObject({ open: false, blocked: 'agency_suspended' });
  });

  it('on a legacy host (D3): open, and sends the member to their own host once it is up', () => {
    expect(agencyDoor(member('abdul', true), null, base)).toEqual({ open: true, ownAgencyOrigin: 'https://abdul.findoraaus.com.au' });
    expect(agencyDoor(member('abdul', false), null, base)).toEqual({ open: true, ownAgencyOrigin: null });
  });

  it('with the feature off nobody is sent anywhere', () => {
    expect(agencyDoor(member('abdul', true), null, null)).toEqual({ open: true, ownAgencyOrigin: null });
  });
});
