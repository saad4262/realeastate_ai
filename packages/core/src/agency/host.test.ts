import { describe, expect, it, vi } from 'vitest';
import type { Db } from '@repo/db';
import { agencyHostBase } from '@repo/auth/agency-host';
import type { JobRow } from '../jobs';
import { agencyHostHandler, hostProvisionerFromEnv, HostProvisionError, vercelProvisioner, wildcardProvisioner, type HostFetch } from './host';

const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A fetch that answers from a queue and records what was asked. */
function fakeFetch(answers: Response[]) {
  const calls: { url: string; method: string; body?: string }[] = [];
  const fn: HostFetch = async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET', ...(typeof init?.body === 'string' ? { body: init.body } : {}) });
    const next = answers.shift();
    if (!next) throw new Error(`unexpected call ${url}`);
    return next;
  };
  return { fn, calls };
}

describe('vercelProvisioner', () => {
  const make = (answers: Response[]) => {
    const f = fakeFetch(answers);
    return { p: vercelProvisioner({ token: 't0k', projectId: 'prj_1', teamId: 'team_9', fetch: f.fn }), calls: f.calls };
  };

  it('adds the domain to the project, with the team and the token', async () => {
    const { p, calls } = make([json(200, { verified: true })]);
    await p.ensure('abdul.findoraaus.com.au');
    expect(calls).toEqual([{ url: 'https://api.vercel.com/v10/projects/prj_1/domains?teamId=team_9', method: 'POST', body: '{"name":"abdul.findoraaus.com.au"}' }]);
  });

  it('treats "already on this project" (409, then 200 on GET) as done — idempotent', async () => {
    const { p, calls } = make([json(409), json(200, { verified: true })]);
    await p.ensure('abdul.findoraaus.com.au');
    expect(calls[1]).toMatchObject({ method: 'GET', url: 'https://api.vercel.com/v9/projects/prj_1/domains/abdul.findoraaus.com.au?teamId=team_9' });
  });

  it('refuses a domain held by another project (409, then 404)', async () => {
    const { p } = make([json(409), json(404)]);
    await expect(p.ensure('abdul.findoraaus.com.au')).rejects.toThrow(/another Vercel project/);
  });

  it('asks Vercel to verify once, and retries (throws) while it is still unverified', async () => {
    const ok = make([json(200, { verified: false }), json(200, { verified: true })]);
    await ok.p.ensure('abdul.findoraaus.com.au');
    expect(ok.calls[1]).toMatchObject({ method: 'POST', url: 'https://api.vercel.com/v9/projects/prj_1/domains/abdul.findoraaus.com.au/verify?teamId=team_9' });
    const not = make([json(200, { verified: false }), json(400, { error: { code: 'missing_txt_record' } })]);
    await expect(not.p.ensure('abdul.findoraaus.com.au')).rejects.toThrow(/not verified/);
  });

  it('throws on any other answer, so the job retries', async () => {
    await expect(make([json(500)]).p.ensure('a.findoraaus.com.au')).rejects.toThrow(/answered 500/);
    await expect(make([json(402)]).p.ensure('a.findoraaus.com.au')).rejects.toThrow(/answered 402/);
  });
});

describe('hostProvisionerFromEnv', () => {
  it('is the wildcard (nothing to add) unless told otherwise', () => {
    expect(hostProvisionerFromEnv({})).toBe(wildcardProvisioner);
    expect(hostProvisionerFromEnv({ AGENCY_HOST_PROVISIONER: 'none' })).toBe(wildcardProvisioner);
  });
  it('needs a token and a project for Vercel, and refuses an unknown name', () => {
    expect(() => hostProvisionerFromEnv({ AGENCY_HOST_PROVISIONER: 'vercel' })).toThrow(HostProvisionError);
    expect(() => hostProvisionerFromEnv({ AGENCY_HOST_PROVISIONER: 'cloudflare' })).toThrow(/not known/);
    expect(hostProvisionerFromEnv({ AGENCY_HOST_PROVISIONER: 'vercel', VERCEL_TOKEN: 't', VERCEL_CONSOLE_PROJECT_ID: 'p' }).name).toBe('vercel');
  });
});

describe('agencyHostHandler', () => {
  const base = agencyHostBase('https://findoraaus.com.au');
  const job = { id: 'j1', agencyId: 'ag-1' } as JobRow;

  /**
   * Just enough of Drizzle: the agency select, then a transaction with the update and (ADR 0148) the approval lookup
   * and the email's insert. `approvedBy`: the admin on an `agency_approved` record, or none (an agency from before).
   */
  function fakeDb(row: { slug: string; readyAt: Date | null } | undefined, approvedBy: string | null = null) {
    const set = vi.fn(() => ({ where: () => ({ returning: async () => [{ name: 'Abdul Realty' }] }) }));
    const emails: Record<string, unknown>[] = [];
    const tx = {
      update: () => ({ set }),
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => (approvedBy ? [{ adminUserId: approvedBy }] : []) }) }) }) }),
      insert: () => ({ values: (v: Record<string, unknown>) => (emails.push(v), { returning: async () => [{ id: 'e1' }] }) }),
      execute: async () => [{ id: 'r1' }],
    };
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }) }),
      transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx),
    };
    return { db: db as unknown as Db, set, emails };
  }

  it('provisions the host, sees it answer on /api/health, then marks it ready', async () => {
    const { db, set, emails } = fakeDb({ slug: 'abdul', readyAt: null });
    const ensure = vi.fn(async () => {});
    const f = fakeFetch([new Response('{}', { status: 200 })]);
    const now = new Date('2026-12-10T00:00:00Z');
    await agencyHostHandler({ base, provisioner: { name: 'x', ensure }, fetch: f.fn, now: () => now })(db, job);
    expect(ensure).toHaveBeenCalledWith('abdul.findoraaus.com.au');
    expect(f.calls[0]?.url).toBe('https://abdul.findoraaus.com.au/api/health');
    expect(set).toHaveBeenCalledWith({ hostReadyAt: now });
    // No approval on record (an agency from before ADR 0148): no email.
    expect(emails).toEqual([]);
  });

  it('emails the owners of an agency an admin approved, with its own address, in the same transaction (ADR 0148)', async () => {
    const { db, emails } = fakeDb({ slug: 'abdul', readyAt: null }, 'admin-1');
    await agencyHostHandler({ base, provisioner: wildcardProvisioner, fetch: fakeFetch([new Response('{}', { status: 200 })]).fn })(db, job);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ adminUserId: 'admin-1', audience: 'agency', agencyId: 'ag-1' });
    expect(String(emails[0]!.body)).toContain('https://abdul.findoraaus.com.au/login');
  });

  it('does not mark it ready while the host does not answer (no certificate yet): the job retries', async () => {
    const { db, set } = fakeDb({ slug: 'abdul', readyAt: null });
    const down: HostFetch = async () => { throw new TypeError('fetch failed'); };
    await expect(agencyHostHandler({ base, provisioner: wildcardProvisioner, fetch: down })(db, job)).rejects.toThrow(/does not answer yet/);
    const redirected = fakeFetch([new Response(null, { status: 307 })]);
    await expect(agencyHostHandler({ base, provisioner: wildcardProvisioner, fetch: redirected.fn })(db, job)).rejects.toThrow(/answered 307/);
    expect(set).not.toHaveBeenCalled();
  });

  it('is a no-op once ready, or when the agency is gone', async () => {
    const ensure = vi.fn(async () => {});
    await agencyHostHandler({ base, provisioner: { name: 'x', ensure } })(fakeDb({ slug: 'abdul', readyAt: new Date() }).db, job);
    await agencyHostHandler({ base, provisioner: { name: 'x', ensure } })(fakeDb(undefined).db, job);
    expect(ensure).not.toHaveBeenCalled();
  });

  it('refuses without a base, or for a slug that cannot be a host', async () => {
    await expect(agencyHostHandler({ base: null })(fakeDb({ slug: 'abdul', readyAt: null }).db, job)).rejects.toThrow(/AGENCY_HOST_BASE/);
    await expect(agencyHostHandler({ base, provisioner: wildcardProvisioner })(fakeDb({ slug: 'admin', readyAt: null }).db, job)).rejects.toThrow(/cannot be a host/);
  });
});
