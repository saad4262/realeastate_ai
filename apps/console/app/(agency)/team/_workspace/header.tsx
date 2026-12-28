import Link from 'next/link';
import type { MemberProfile } from '@repo/core/team-workspace';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { initialsOf, roleLabel } from '../member-table';
import { WorkspaceTabs } from './workspace-tabs';
import type { WorkspaceKind } from './tabs';

/**
 * ADR 0144: the workspace head from the Stitch design — crumbs, the person (online, role chip, position · team ·
 * office · number), Message / Edit / Handover, then the tab bar.
 */
export function WorkspaceHeader({ m, kind }: { m: MemberProfile; kind: WorkspaceKind }) {
  const base = `/team/${kind === 'staff' ? 'staff' : 'agents'}/${m.userId}`;
  const line = [
    m.job.positionTitle ?? (kind === 'staff' ? 'Staff' : 'Agent'),
    m.teams[0]?.name ?? m.job.department,
    m.office?.name,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <nav className={w.crumbs} aria-label="Breadcrumb">
        <Link href="/team">Agency Management</Link>
        <span aria-hidden>/</span>
        <Link href={kind === 'staff' ? '/team/staff' : '/team/agents'}>
          {kind === 'staff' ? 'Staff' : 'Agents'}
        </Link>
        <span aria-hidden>/</span>
        <span className={w.crumbNow}>{m.name}</span>
      </nav>
      <section className={w.profileHead}>
        <div className={w.profileWho}>
          <span className={w.bigAvatar} aria-hidden>
            {initialsOf(m.name)}
            <span className={`${w.presence} ${m.online ? '' : w.presenceAway}`} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <h1 className={w.h1}>{m.name}</h1>
              <span className={m.status === 'active' ? f.pillOk : f.pillWarn}>
                {m.status === 'active' ? 'Active' : 'Suspended'}
                {m.online ? ' · Online' : ''}
              </span>
              <span className={f.pill}>{roleLabel(m.role)} Role</span>
            </div>
            <p className={w.sub}>
              {line}
              {m.memberNumber ? (
                <>
                  {' · '}
                  <span className={w.fieldMono}>{m.memberNumber}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className={w.actions}>
          <Link href={`/team/chat?with=${m.userId}`} className={f.btnPrimary}>
            <span className={f.glyph} aria-hidden>
              chat
            </span>
            Message {m.name.split(' ')[0]}
          </Link>
          <Link href={`${base}/access`} className={f.btn}>
            Edit Permissions
          </Link>
          {kind === 'agent' && m.role !== 'owner' ? (
            <Link href={`/team/remove/${m.userId}`} className={f.btn}>
              Handover Records
            </Link>
          ) : null}
        </div>
      </section>
      <WorkspaceTabs
        kind={kind}
        base={base}
        counts={
          kind === 'agent'
            ? {
                listings: m.figures.activeListings,
                leads: m.figures.openLeads,
                crm: m.figures.contacts,
              }
            : { responsibilities: m.figures.openTasks }
        }
      />
    </>
  );
}
