import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agencyHostBase, agencyOrigin, agencySlugFromHost, isAllowedAgencySlug, surfaceForPath, surfaceForRequest } from './agency-host';

const prod = agencyHostBase('https://findoraaus.com.au');
const local = agencyHostBase('http://lvh.me:3001');

describe('agencyHostBase', () => {
  it('reads an origin and refuses anything else', () => {
    expect(prod).toEqual({ protocol: 'https:', hostname: 'findoraaus.com.au', port: '' });
    expect(local).toEqual({ protocol: 'http:', hostname: 'lvh.me', port: '3001' });
    expect(agencyHostBase(undefined)).toBeNull();
    expect(agencyHostBase('  ')).toBeNull();
    expect(agencyHostBase('findoraaus.com.au')).toBeNull();
    expect(agencyHostBase('ftp://findoraaus.com.au')).toBeNull();
    expect(agencyHostBase('https://findoraaus.com.au/console')).toBeNull();
    expect(agencyHostBase('https://u:p@findoraaus.com.au')).toBeNull();
  });
});

describe('isAllowedAgencySlug', () => {
  it('takes DNS labels that slugifyAgency makes', () => {
    for (const s of ['abdul', 'abdul-agency', 'a', 'ray-white-2', '9am', 'x'.repeat(63)]) expect(isAllowedAgencySlug(s)).toBe(true);
  });
  it('refuses the console hosts, platform names, bad labels and punycode', () => {
    for (const s of ['admin', 'agents', 'agency', 'www', 'api', 'archived-listings', '', '-a', 'a-', 'A', 'a_b', 'a.b', 'xn--abc', 'a--b', 'x'.repeat(64)]) {
      expect(isAllowedAgencySlug(s)).toBe(false);
    }
  });
});

describe('agencySlugFromHost', () => {
  it('names the agency on its own host, any case, with a port or a trailing dot', () => {
    expect(agencySlugFromHost('abdul.findoraaus.com.au', prod)).toBe('abdul');
    expect(agencySlugFromHost('ABDUL.FindoraAus.com.au', prod)).toBe('abdul');
    expect(agencySlugFromHost('abdul.findoraaus.com.au.', prod)).toBe('abdul');
    expect(agencySlugFromHost('abdul.lvh.me:3001', local)).toBe('abdul');
  });
  it('is null for the console hosts, the apex, nested names, other domains and a lookalike root', () => {
    for (const h of ['agency.findoraaus.com.au', 'agents.findoraaus.com.au', 'admin.findoraaus.com.au', 'www.findoraaus.com.au', 'findoraaus.com.au', 'a.b.findoraaus.com.au', 'abdul.vercel.app', 'abdul.evilfindoraaus.com.au', 'abdul.findoraaus.com.au.evil.com', '']) {
      expect(agencySlugFromHost(h, prod)).toBeNull();
    }
  });
  it('is null when the feature is off', () => {
    expect(agencySlugFromHost('abdul.findoraaus.com.au', null)).toBeNull();
  });
});

describe('agencyOrigin', () => {
  it('builds the host with the base protocol and port', () => {
    expect(agencyOrigin('abdul', prod)).toBe('https://abdul.findoraaus.com.au');
    expect(agencyOrigin('abdul', local)).toBe('http://abdul.lvh.me:3001');
  });
  it('is null for a slug that cannot be a host, or with the feature off', () => {
    expect(agencyOrigin('admin', prod)).toBeNull();
    expect(agencyOrigin('a.evil.com/x', prod)).toBeNull();
    expect(agencyOrigin(null, prod)).toBeNull();
    expect(agencyOrigin('abdul', null)).toBeNull();
  });
});

describe('surfaceForPath / surfaceForRequest (ADR 0113, D1)', () => {
  const groupDirs = (group: string) =>
    readdirSync(resolve(__dirname, `../../../apps/console/app/(${group})`), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('('))
      .map((d) => `/${d.name}`);

  it('every page of the agent desk is the agent surface, every agency page the agency one', () => {
    const agent = groupDirs('agent');
    const agency = groupDirs('agency');
    expect(agent.length).toBeGreaterThan(5);
    expect(agency.length).toBeGreaterThan(5);
    for (const p of agent) expect([p, surfaceForPath(p)]).toEqual([p, 'agent']);
    for (const p of agency) expect([p, surfaceForPath(p)]).toEqual([p, 'agency']);
    expect(surfaceForPath('/my-leads/123')).toBe('agent');
    expect(surfaceForPath('/assistantx')).toBe('agency');
    expect(surfaceForPath('/')).toBe('agency');
  });

  it('an API call takes the surface of the same-origin page it came from, else the agent desk', () => {
    const origin = 'https://abdul.findoraaus.com.au';
    expect(surfaceForRequest('/api/assistant', `${origin}/overview`, origin)).toBe('agency');
    expect(surfaceForRequest('/api/assistant', `${origin}/my-leads?x=1`, origin)).toBe('agent');
    expect(surfaceForRequest('/api/assistant', 'https://evil.example/overview', origin)).toBe('agent');
    expect(surfaceForRequest('/api/assistant', 'https://other.findoraaus.com.au/overview', origin)).toBe('agent');
    expect(surfaceForRequest('/api/assistant', null, origin)).toBe('agent');
    expect(surfaceForRequest('/api/help', 'not a url', origin)).toBe('agent');
    expect(surfaceForRequest('/overview', null, origin)).toBe('agency');
  });
});
