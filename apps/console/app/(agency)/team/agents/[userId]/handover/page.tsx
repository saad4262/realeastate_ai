import Link from 'next/link';
import { handoverPreview } from '@repo/core/team-workspace';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../../lib/db';
import { getTeamRoster } from '../../../../../../lib/team-roster';
import { getMember } from '../../../_workspace/get-member';
import { HandoverForm } from '../../../_workspace/handover-form';

/**
 * ADR 0144, "Handover Records": give this agent's contacts, open leads and listings to another agent. Both stay in the
 * agency; appointments stay (Remove from the agency moves those with their calendar bookings).
 */
export default async function HandoverPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { actor, member } = await getMember(userId);
  const [preview, { roster }] = await Promise.all([
    handoverPreview(getConsoleDb(), actor, userId),
    getTeamRoster(),
  ]);
  const receivers = roster
    .filter(
      (r) =>
        r.userId !== userId &&
        r.status === 'active' &&
        r.memberKind === 'agent' &&
        r.role !== 'read_only',
    )
    .map((r) => ({ userId: r.userId, name: r.name }));
  return (
    <div className={w.cols}>
      <section className={w.card}>
        <div className={w.cardHead}>
          <div>
            <h2 className={w.cardTitle}>Handover Records</h2>
            <p className={w.cardSub}>
              Give {member.name}&apos;s work to another agent — for leave, or a change of patch.{' '}
              {member.name} stays in the agency.
            </p>
          </div>
        </div>
        <div className={w.cardBody}>
          <HandoverForm userId={userId} name={member.name} receivers={receivers} counts={preview} />
        </div>
      </section>
      <aside className={w.card}>
        <div className={w.cardHead}>
          <h2 className={w.cardTitle}>What they hold</h2>
        </div>
        <div className={w.cardBody}>
          <div className={w.list}>
            <div className={w.listRow}>
              Assigned contacts<strong>{preview.contacts}</strong>
            </div>
            <div className={w.listRow}>
              Open leads<strong>{preview.leads}</strong>
            </div>
            <div className={w.listRow}>
              Open offers<strong>{preview.offers}</strong>
            </div>
            <div className={w.listRow}>
              Live listings<strong>{preview.listings}</strong>
            </div>
          </div>
          <p className={w.insightText} style={{ marginTop: 12 }}>
            Offers go only to an owner or admin; given to an agent, they stay with {member.name}.
            Appointments stay too — to move those with their calendar bookings, use{' '}
            <Link href={`/team/remove/${userId}`} className={w.link}>
              Remove from the agency
            </Link>
            .
          </p>
        </div>
      </aside>
    </div>
  );
}
