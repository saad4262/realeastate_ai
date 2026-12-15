import { SocialPostPage } from '@/components/social-posts/post-page';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** One social post, or `new` (ADR 0117). */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [session, { id }, sp] = await Promise.all([requireConsoleAccess('agent'), params, searchParams]);
  return <SocialPostPage session={session} basePath="/my-social-posts" id={id} saved={sp.saved === '1'} />;
}
