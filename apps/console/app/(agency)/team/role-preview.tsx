import Link from 'next/link';
import { MATRIX_COLUMNS, type MatrixCell, type MatrixRow } from '@repo/core/team-workspace';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';

const HEAD: Record<(typeof MATRIX_COLUMNS)[number], string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  approve: 'Approve',
  export: 'Export',
};

/** One matrix cell, coloured as the design does: yes green, limited amber, no red, none grey. */
export function MatrixValue({ v }: { v: MatrixCell }) {
  const tone =
    v === 'All' || v === 'Yes'
      ? { color: 'var(--ok)' }
      : v === 'Own' || v === 'Assigned'
        ? { color: 'var(--warn)' }
        : v === 'No'
          ? { color: 'var(--bad)' }
          : { color: 'var(--muted)' };
  return <span style={{ ...tone, fontWeight: 500 }}>{v === 'All' || v === 'Yes' ? 'Yes' : v}</span>;
}

/** ADR 0144: the module matrix (from can()), used by the Dashboard preview and the Roles page. */
export function MatrixTable({ rows }: { rows: MatrixRow[] }) {
  return (
    <div className={w.tableWrap}>
      <table className={`${w.table} ${w.tableCompact}`}>
        <thead>
          <tr>
            <th>Module</th>
            {MATRIX_COLUMNS.map((c) => (
              <th key={c}>{HEAD[c]}</th>
            ))}
            <th>Data Scope</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              {MATRIX_COLUMNS.map((c) => (
                <td key={c}>
                  <MatrixValue v={r.cells[c]} />
                </td>
              ))}
              <td className={w.muted}>{r.scope}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RolePreview({ rows, roleName }: { rows: MatrixRow[]; roleName: string }) {
  return (
    <section className={w.card}>
      <div className={`${w.cardHead} ${w.cardHeadRule}`}>
        <div>
          <h2 className={w.cardTitle}>Role-Based Access — {roleName}</h2>
          <p className={w.cardSub}>Read from the same rules the server enforces on every action.</p>
        </div>
        <Link href="/team/roles" className={w.link}>
          All roles →
        </Link>
      </div>
      <MatrixTable rows={rows} />
      <p className={f.hint} style={{ padding: '0 16px 12px' }}>
        Yes = anyone&apos;s · Own / Assigned = only their own records · No = not allowed · — = not
        part of this module.
      </p>
    </section>
  );
}
