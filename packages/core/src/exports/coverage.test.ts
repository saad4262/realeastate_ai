import { describe, expect, it } from 'vitest';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import * as schema from '@repo/db/schema';
import { CSV_STEPS, MEMBER_EXPORT_TABLES, NOT_IN_MEMBER_EXPORT } from './full';

/**
 * ADR 0108: the backup is complete by construction. Every table that carries an agency's data (an `agency_id`, or a
 * foreign key to a table that has one) is either read into a file of the member's backup or named as left out, with
 * the reason. A new table fails here until someone decides which.
 */
const tables = () =>
  (Object.values(schema) as unknown[])
    .filter((v): v is PgTable => is(v, PgTable))
    .map((t) => {
      const c = getTableConfig(t);
      return { name: c.name, columns: c.columns.map((x) => x.name), refs: c.foreignKeys.map((f) => getTableConfig(f.reference().foreignTable).name) };
    });

describe('the member backup covers every agency table (ADR 0108)', () => {
  const all = tables();
  const direct = all.filter((t) => t.columns.includes('agency_id')).map((t) => t.name);
  const children = all.filter((t) => !direct.includes(t.name) && t.refs.some((r) => r !== 'agency' && direct.includes(r))).map((t) => t.name);
  const agencyData = [...direct, ...children];

  it('each agency table is exported or left out on purpose, never both, never neither', () => {
    const missing = agencyData.filter((t) => !(t in MEMBER_EXPORT_TABLES) && !(t in NOT_IN_MEMBER_EXPORT));
    expect(missing, 'add the new table to MEMBER_EXPORT_TABLES (and a CSV step) or NOT_IN_MEMBER_EXPORT with a reason').toEqual([]);
    expect(Object.keys(MEMBER_EXPORT_TABLES).filter((t) => t in NOT_IN_MEMBER_EXPORT)).toEqual([]);
    const names = all.map((t) => t.name);
    expect([...Object.keys(MEMBER_EXPORT_TABLES), ...Object.keys(NOT_IN_MEMBER_EXPORT)].filter((t) => !names.includes(t)), 'a list names a table that no longer exists').toEqual([]);
  });

  it('every file named is a file the export writes', () => {
    const files = CSV_STEPS.map((s) => s.file);
    expect(Object.values(MEMBER_EXPORT_TABLES).filter((f) => !files.includes(f))).toEqual([]);
    expect(new Set(files).size, 'two steps write one file').toBe(files.length);
  });

  it('nothing secret-looking is in an exported table without a decision', () => {
    // The exported tables' columns that look like a secret: none today; a new one must be dropped from its file.
    const secret = /(^|_)(token|secret|password|hash)$|_enc$/;
    const found = all.filter((t) => t.name in MEMBER_EXPORT_TABLES).flatMap((t) => t.columns.filter((c) => secret.test(c)).map((c) => `${t.name}.${c}`));
    expect(found).toEqual([]);
  });
});
