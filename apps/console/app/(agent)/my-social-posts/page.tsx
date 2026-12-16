import { SocialPostsList } from '@/components/social-posts/posts-list';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** Marketing → Social posts (ADR 0117): the posts this person wrote. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireConsoleAccess('agent');
  return <SocialPostsList session={session} basePath="/my-social-posts" searchParams={await searchParams} />;
}
