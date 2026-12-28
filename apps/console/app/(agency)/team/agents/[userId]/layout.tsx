import { notFound } from 'next/navigation';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getMember } from '../../_workspace/get-member';
import { WorkspaceHeader } from '../../_workspace/header';

/** ADR 0144: the Agent workspace frame — header and tabs over each tab's page. */
export default async function MemberWorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const { member } = await getMember(userId);
  // The other kind's workspace is the other URL: an agent is never drawn with the staff tabs.
  if (member.kind !== 'agent') notFound();
  return (
    <div className={`${f.root} ${w.page}`}>
      <WorkspaceHeader m={member} kind="agent" />
      {children}
    </div>
  );
}
