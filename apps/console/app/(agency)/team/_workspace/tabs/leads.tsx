import Link from 'next/link';
import { loadMemberLeads } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { Card, money, Stat, when } from './ui';

const KIND: Record<string, string> = {
  enquiry: 'Buyer enquiry',
  inspection: 'Inspection',
  appraisal: 'Vendor appraisal',
  offer: 'Offer',
};
const STAGE: Record<string, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  nurture: 'Nurture',
};

export async function LeadsTab({ actor, userId }: { actor: Actor; userId: string }) {
  const d = await loadMemberLeads(getConsoleDb(), actor, userId);
  return (
    <>
      <section className={w.stats}>
        <Stat icon="trending_up" label="Active Opportunities" value={d.open} />
        <Stat icon="local_fire_department" tone="warn" label="Hot / Offer Ready" value={d.hot} />
        <Stat
          icon="request_quote"
          tone="ok"
          label="Offers in Pipeline"
          value={money(d.pipelineValue)}
          note="Sum of open offers"
        />
        <Stat
          icon="person"
          tone="muted"
          label="Assigned To Them"
          value={d.open}
          note="Not closed"
        />
      </section>
      <Card
        title="Leads & Opportunities"
        sub="Open leads assigned to them, most urgent first."
        flush
      >
        {d.rows.length ? (
          <div className={w.tableWrap}>
            <table className={w.table}>
              <thead>
                <tr>
                  <th>Opportunity / Contact</th>
                  <th>Type</th>
                  <th>Property Interest</th>
                  <th>Stage</th>
                  <th>Value</th>
                  <th>Priority</th>
                  <th>Next Action</th>
                  <th className={w.right}>View</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((l) => (
                  <tr key={l.leadId}>
                    <td>
                      <p className={w.name}>{l.who}</p>
                      <p className={w.mono}>{l.source ?? 'Direct'}</p>
                    </td>
                    <td className={w.nowrap}>{KIND[l.kind] ?? l.kind}</td>
                    <td>{l.property ?? '—'}</td>
                    <td className={w.nowrap}>{STAGE[l.status] ?? l.status}</td>
                    <td className={w.nowrap}>{l.value ? money(l.value) : '—'}</td>
                    <td className={w.nowrap}>
                      <span
                        className={l.urgency === 'high' || l.kind === 'offer' ? f.pillWarn : f.pill}
                      >
                        {l.urgency === 'high' || l.kind === 'offer'
                          ? 'Hot'
                          : l.status === 'qualified'
                            ? 'Warm'
                            : 'Normal'}
                      </span>
                    </td>
                    <td>
                      {l.nextAction
                        ? `${l.nextAction}${l.nextActionAt ? ` · ${when(l.nextActionAt)}` : ''}`
                        : '—'}
                    </td>
                    <td className={w.right}>
                      <Link
                        href={l.contactId ? `/leads/${l.contactId}?lead=${l.leadId}` : '/leads'}
                        className={w.link}
                      >
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={w.empty}>No open leads assigned to them.</p>
        )}
      </Card>
    </>
  );
}
