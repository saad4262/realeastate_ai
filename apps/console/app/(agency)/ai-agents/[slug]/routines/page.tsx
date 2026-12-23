import { AgentSectionPage } from '@/components/ai-agents/pages';

export const dynamic = 'force-dynamic';

/** Routines' View All. The folder holds routines/[id] too, and a folder wins over [section], so it needs its own page. */
export default async function AiAgentRoutines({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <AgentSectionPage surface="agency" slug={slug} section="routines" />;
}
