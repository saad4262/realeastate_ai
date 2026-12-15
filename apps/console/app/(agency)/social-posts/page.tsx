import { SocialPostsList } from '@/components/social-posts/posts-list';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** Marketing → Social posts (ADR 0117): the agency's posts, every one for owners and admins. */
export default async function Page() {
  const session = await requireConsoleAccess('agency');
  return <SocialPostsList session={session} basePath="/social-posts" />;
}
