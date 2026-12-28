import Link from 'next/link';
import { loadMemberContacts } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { Card, Stat, when } from './ui';

export async function CrmTab({ actor, userId }: { actor: Actor; userId: string }) {
  const d = await loadMemberContacts(getConsoleDb(), actor, userId);
  return (
    <>
      <section className={w.stats}>
        <Stat icon="contacts" label="Total Assigned Contacts" value={d.total} />
        <Stat icon="event_upcoming" tone="warn" label="Follow-ups Due Today" value={d.dueToday} />
        <Stat icon="forum" tone="ok" label="With an Open Lead" value={d.withOpenLead} />
        <Stat icon="person_add" tone="muted" label="New This Month" value={d.newThisMonth} />
      </section>
      <Card title="CRM & Contacts" sub="Contacts assigned to them, follow-ups first." flush>
        {d.rows.length ? (
          <div className={w.tableWrap}>
            <table className={w.table}>
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>Roles</th>
                  <th>Phone / Email</th>
                  <th>Properties</th>
                  <th>Last Activity</th>
                  <th>Next Follow-up</th>
                  <th className={w.right}>Profile</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((c) => (
                  <tr key={c.contactId}>
                    <td className={w.name}>{c.name}</td>
                    <td>{c.roles.join(' · ') || '—'}</td>
                    <td>{[c.phone, c.email].filter(Boolean).join(' · ') || '—'}</td>
                    <td>{c.properties}</td>
                    <td className={w.nowrap}>{when(c.lastActivityAt)}</td>
                    <td>
                      {c.nextAction
                        ? `${c.nextAction}${c.nextActionAt ? ` · ${when(c.nextActionAt)}` : ''}`
                        : c.nextActionAt
                          ? when(c.nextActionAt)
                          : '—'}
                    </td>
                    <td className={w.right}>
                      <Link href={`/customers/${c.contactId}`} className={w.link}>
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={w.empty}>No contacts assigned to them.</p>
        )}
      </Card>
    </>
  );
}
