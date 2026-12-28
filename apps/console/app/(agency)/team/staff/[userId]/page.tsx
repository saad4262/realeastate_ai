import { getMember } from '../../_workspace/get-member';
import { OverviewTab } from '../../_workspace/tabs/overview';

/** ADR 0144: the staff workspace's Overview tab. */
export default async function MemberOverviewPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const { actor, member } = await getMember(userId);
  return <OverviewTab actor={actor} m={member} />;
}
