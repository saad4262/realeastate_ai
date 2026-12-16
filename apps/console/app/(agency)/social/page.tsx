import { SocialInbox } from '@/components/social/social-inbox';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** Daily work → Social inbox (ADR 0115): the agency's own Facebook Pages' and Instagram account's messages and comments. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireConsoleAccess('agency');
  return <SocialInbox session={session} searchParams={searchParams} />;
}
