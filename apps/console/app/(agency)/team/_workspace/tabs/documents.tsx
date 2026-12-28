import type { MemberProfile } from '@repo/core/team-workspace';
import w from '@/components/team/workspace.module.css';
import { Card } from './ui';

/** ADR 0145: the owner-only HR vault. Built in the vault step; until then this says so plainly. */
export function DocumentsTab({ m }: { m: MemberProfile }) {
  return (
    <Card title="Documents & Compliance" sub="Owner-only HR vault (ADR 0145)">
      <p className={w.insightText}>
        {m.name}&apos;s employment agreement, police check, CPD certificates, insurance, emergency contact and payroll details are
        kept here, encrypted, and only the owner (and admins the owner allows) can open them.
      </p>
    </Card>
  );
}
