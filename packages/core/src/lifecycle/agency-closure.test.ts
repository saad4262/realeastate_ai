import { describe, expect, it } from 'vitest';
import { unclassified, type Catalog } from './agency-closure';

/** ADR 0093. Export and deletion run end to end in the smoke group "Agency closure". */
describe('unclassified: a new table or secret column stops the export until someone decides', () => {
  const base: Catalog = { direct: ['contact', 'agent_invite'], children: [{ table: 'contact_role', parent: 'contact', column: 'contact_id' }], secretColumns: [{ table: 'agent_invite', column: 'token' }] };
  it('the known lists cover it', () => {
    expect(unclassified(base)).toEqual([]);
  });
  it('a child table nobody classified', () => {
    expect(unclassified({ ...base, children: [...base.children, { table: 'new_child', parent: 'contact', column: 'contact_id' }] })).toEqual(['child table new_child (of contact) is neither exported nor excluded']);
  });
  it('a secret-looking column that is not redacted (an excluded table needs none)', () => {
    expect(unclassified({ ...base, secretColumns: [{ table: 'contact', column: 'api_secret' }, { table: 'job', column: 'refresh_token' }] })).toEqual(['contact.api_secret looks secret and is not redacted']);
  });
});

describe('deleteAgency removes the agency’s files, the HR vault’s included (ADR 0145)', () => {
  /** Answers each awaited select in order; the transaction's writes do nothing. */
  function fakeDb(answers: unknown[][]) {
    let i = 0;
    const chain = (): Record<string, unknown> => {
      const c: Record<string, unknown> = {};
      for (const m of ['from', 'where', 'innerJoin', 'leftJoin', 'orderBy']) c[m] = () => c;
      c.limit = async () => answers[i++] ?? [];
      c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answers[i++] ?? []).then(res, rej);
      return c;
    };
    const tx = {
      select: () => chain(),
      insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
      delete: () => ({ where: async () => undefined }),
      update: () => ({ set: () => ({ where: () => Object.assign(Promise.resolve(undefined), { returning: async () => [] }) }) }),
    };
    return { select: () => chain(), transaction: async (cb: (t: unknown) => Promise<unknown>) => cb(tx) } as never;
  }

  it('deletes the document files and the HR files, and reports them', async () => {
    const closedAt = new Date('2026-01-01T00:00:00Z');
    const db = fakeDb([
      [{ slug: 'gone-realty', status: 'suspended' }],
      [{ at: closedAt.toISOString() }],
      [{ key: 'agency/doc-1.pdf' }],
      [{ key: 'hr/a/u/file-1' }, { key: null }, { key: 'hr/a/u/file-2' }],
      [{ id: 'archive' }],
    ]);
    const deleted: string[] = [];
    const { deleteAgency } = await import('./agency-closure');
    const r = await deleteAgency(db, 'agency-1', {
      confirmSlug: 'gone-realty',
      now: new Date('2026-02-01T00:00:00Z'),
      minDays: 30,
      deleteFile: async (k) => (deleted.push(k), true),
    });
    expect(deleted).toEqual(['agency/doc-1.pdf', 'hr/a/u/file-1', 'hr/a/u/file-2']);
    expect(r.filesDeleted).toBe(3);
  });
});
