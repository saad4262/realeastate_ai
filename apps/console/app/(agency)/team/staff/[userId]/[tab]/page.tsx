import { notFound } from 'next/navigation';
import { listListingLabels } from '@repo/core/team-workspace';
import { getConsoleDb } from '../../../../../../lib/db';
import { getMember } from '../../../_workspace/get-member';
import { isTab } from '../../../_workspace/tabs';
import { AccessTab } from '../../../_workspace/tabs/access';
import { ActivityTab } from '../../../_workspace/tabs/activity';
import { CrmTab } from '../../../_workspace/tabs/crm';
import { DepartmentTab } from '../../../_workspace/tabs/department';
import { DetailsTab } from '../../../_workspace/tabs/details';
import { DocumentsTab } from '../../../_workspace/tabs/documents';
import { LeadsTab } from '../../../_workspace/tabs/leads';
import { ListingsTab } from '../../../_workspace/tabs/listings';
import { PerformanceTab } from '../../../_workspace/tabs/performance';
import { ResponsibilitiesTab } from '../../../_workspace/tabs/responsibilities';
import { TeamsTab } from '../../../_workspace/tabs/teams';

/** ADR 0144: one tab of the staff workspace. */
export default async function MemberTabPage({
  params,
}: {
  params: Promise<{ userId: string; tab: string }>;
}) {
  const { userId, tab } = await params;
  if (!isTab('staff', tab) || !tab) notFound();
  const { actor, member } = await getMember(userId);
  switch (tab) {
    case 'details':
      return <DetailsTab m={member} />;
    case 'listings':
      return <ListingsTab actor={actor} userId={userId} />;
    case 'leads':
      return <LeadsTab actor={actor} userId={userId} />;
    case 'crm':
      return <CrmTab actor={actor} userId={userId} />;
    case 'performance':
      return <PerformanceTab actor={actor} userId={userId} />;
    case 'teams':
      return <TeamsTab m={member} />;
    case 'access':
      return <AccessTab actor={actor} m={member} />;
    case 'activity':
      return <ActivityTab actor={actor} userId={userId} />;
    case 'documents':
      return <DocumentsTab actor={actor} m={member} />;
    case 'department':
      return <DepartmentTab m={member} />;
    case 'responsibilities':
      return (
        <ResponsibilitiesTab
          actor={actor}
          userId={userId}
          listings={await listListingLabels(getConsoleDb(), actor)}
        />
      );
    default:
      notFound();
  }
}
