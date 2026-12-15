import { describe, expect, it } from 'vitest';
import { fakeFetch } from '../integrations/fake-fetch';
import { linkedinOrgs } from './pages';

/** ADR 0118: the Company Pages a LinkedIn member may post for, against scripted answers — never the network. */
describe('linkedinOrgs', () => {
  it('approved posting roles only, either URN field, named one by one; a Page it cannot read is named by its number', async () => {
    const { impl, calls } = fakeFetch([
      {
        status: 200,
        body: {
          elements: [
            { role: 'ADMINISTRATOR', organization: 'urn:li:organization:111', state: 'APPROVED' },
            { role: 'CONTENT_ADMINISTRATOR', organizationTarget: 'urn:li:organization:222', state: 'APPROVED' },
            { role: 'ANALYST', organization: 'urn:li:organization:333', state: 'APPROVED' },
            { role: 'ADMINISTRATOR', organization: 'urn:li:organization:111', state: 'APPROVED' },
            { role: 'ADMINISTRATOR', organization: 'urn:li:person:x', state: 'APPROVED' },
          ],
        },
      },
      { status: 200, body: { localizedName: 'Harbour Realty' } },
      { status: 403, body: { message: 'not an admin' } },
    ]);
    const got = await linkedinOrgs(impl, 'AT', 'acc');
    expect(got.map((p) => [p.externalId, p.name])).toEqual([
      ['urn:li:organization:111', 'Harbour Realty'],
      ['urn:li:organization:222', 'Company Page 222'],
    ]);
    expect(got.every((p) => p.platform === 'linkedin' && p.token === null && p.accountId === 'acc')).toBe(true);
    expect(calls[0]!.url).toBe('https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&state=APPROVED&count=100');
    expect(calls[0]!.headers).toMatchObject({ authorization: 'Bearer AT', 'x-restli-protocol-version': '2.0.0' });
  });
});
