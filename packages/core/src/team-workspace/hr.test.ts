import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { addHrDocument, loadHr, revealHr, saveHr, setHrAccess } from './hr';

const agency = '11111111-1111-1111-1111-111111111111';
const member = '22222222-2222-2222-2222-222222222222';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const admin: Actor = { userId: 'u-admin', agencyId: agency, membershipRole: 'admin' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

/** A tiny in-memory stand-in: select().from().where().limit() answers from `answers` in order; writes are kept. */
function fakeDb(answers: unknown[][]) {
  let i = 0;
  const writes: { op: string; v: Record<string, unknown> }[] = [];
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const m of ['from', 'where', 'orderBy']) c[m] = () => c;
    c.limit = async () => answers[i++] ?? [];
    c.then = (res: (v: unknown) => unknown) => Promise.resolve(answers[i++] ?? []).then(res);
    return c;
  };
  const w = {
    insert: () => ({
      values: async (v: Record<string, unknown>) => {
        writes.push({ op: 'insert', v });
      },
    }),
    update: () => ({
      set: (v: Record<string, unknown>) => ({
        where: () => {
          writes.push({ op: 'update', v });
          const p = Promise.resolve();
          return Object.assign(p, { returning: async () => [{ id: 'm' }] });
        },
      }),
    }),
  };
  const db = {
    select: () => chain(),
    ...w,
    transaction: async (cb: (t: unknown) => Promise<void>) => cb({ select: () => chain(), ...w }),
  } as unknown as Db;
  return { db, writes };
}

describe('HR vault (ADR 0145)', () => {
  const before = process.env.INTEGRATION_TOKEN_KEY;
  beforeEach(() => {
    process.env.INTEGRATION_TOKEN_KEY = randomBytes(32).toString('base64');
  });
  afterEach(() => {
    process.env.INTEGRATION_TOKEN_KEY = before;
  });

  it('stores the bank account and address encrypted, never in plain text, and keeps only the last four digits plain', async () => {
    const { db, writes } = fakeDb([[{ id: 'm' }], []]);
    await saveHr(db, owner, member, {
      bankBsb: '063-010',
      bankAccount: '1234 4821',
      homeAddress: '48 Burnley St, Richmond',
      emergencyName: 'Mark',
    });
    const row = writes.find(
      (x) => x.op === 'insert' && 'agencyId' in x.v && 'userId' in x.v && !('action' in x.v),
    )!.v;
    expect(JSON.stringify(row)).not.toMatch(/12344821|063010|Burnley/);
    expect(row).toMatchObject({ bankAccountLast4: '4821', emergencyName: 'Mark' });
    expect(String(row.bankAccountEnc)).toMatch(/^v1\./);
    const audit = writes.find((x) => x.v.action === 'hr_changed')!.v;
    expect(JSON.stringify(audit)).not.toMatch(/4821|Burnley|Mark/);
  });

  it('reveals what it stored, and audits the reveal by field name', async () => {
    const save = fakeDb([[{ id: 'm' }], []]);
    await saveHr(save.db, owner, member, { bankAccount: '12344821' });
    const row = save.writes.find((x) => x.op === 'insert' && 'bankAccountEnc' in x.v)!.v;
    const read = fakeDb([[{ id: 'm' }], [{ ...row }]]);
    await expect(revealHr(read.db, owner, member, 'bankAccount')).resolves.toBe('12344821');
    expect(read.writes.find((x) => x.v.action === 'hr_revealed')!.v.detail).toEqual({
      field: 'bank account',
    });
  });

  it('an admin opens it only with HR access; an agent never', async () => {
    await expect(loadHr(fakeDb([[{ on: false }]]).db, admin, member)).rejects.toThrow('HR vault');
    await expect(
      loadHr(fakeDb([[{ on: true }], [{ id: 'm' }], [], []]).db, admin, member),
    ).resolves.toMatchObject({ exists: false });
    await expect(loadHr(fakeDb([]).db, agent, member)).rejects.toThrow('HR vault');
  });

  it('refuses to save a secret without the key, and bad bank numbers', async () => {
    delete process.env.INTEGRATION_TOKEN_KEY;
    await expect(
      saveHr(fakeDb([[{ id: 'm' }], []]).db, owner, member, { bankAccount: '12344821' }),
    ).rejects.toThrow('not set up');
    process.env.INTEGRATION_TOKEN_KEY = randomBytes(32).toString('base64');
    await expect(
      saveHr(fakeDb([[{ id: 'm' }]]).db, owner, member, { bankBsb: '12345' }),
    ).rejects.toThrow('6 digits');
    await expect(
      saveHr(fakeDb([[{ id: 'm' }]]).db, owner, member, { bankAccount: '12ab' }),
    ).rejects.toThrow('5 to 10 digits');
  });

  it('only the owner gives HR access', async () => {
    await expect(setHrAccess(fakeDb([]).db, admin, member, true)).rejects.toThrow('Only the owner');
    await expect(setHrAccess(fakeDb([]).db, owner, member, true)).resolves.toBeUndefined();
  });

  it('records an HR file only from this member’s folder, and only once it really arrived', async () => {
    const doc = { category: 'Background', title: 'National Police Check' };
    const here = `hr/${agency}/${member}/abc`;
    await expect(
      addHrDocument(
        fakeDb([[{ id: 'm' }]]).db,
        owner,
        member,
        doc,
        `hr/${agency}/someone-else/abc`,
        async () => ({ contentType: 'application/pdf', bytes: 10 }),
      ),
    ).rejects.toThrow('not this member');
    await expect(
      addHrDocument(fakeDb([[{ id: 'm' }]]).db, owner, member, doc, here, async () => null),
    ).rejects.toThrow('did not arrive');
    await expect(
      addHrDocument(fakeDb([[{ id: 'm' }]]).db, owner, member, doc, here, async () => ({
        contentType: 'text/html',
        bytes: 10,
      })),
    ).rejects.toThrow('PDF or image');
    const ok = fakeDb([[{ id: 'm' }]]);
    await expect(
      addHrDocument(ok.db, owner, member, doc, here, async () => ({
        contentType: 'application/pdf',
        bytes: 10,
      })),
    ).resolves.toHaveProperty('id');
    expect(ok.writes.find((x) => x.op === 'insert' && 'storageKey' in x.v)!.v).toMatchObject({
      storageKey: here,
      category: 'Background',
    });
  });
});
