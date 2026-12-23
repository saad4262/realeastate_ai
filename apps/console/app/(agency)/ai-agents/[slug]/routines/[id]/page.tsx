import { RoutineDetailPage } from '@/components/ai-agents/pages';

export const dynamic = 'force-dynamic';

/** Agency console → AI Agents → an agent's routine: instructions, schedule, on/off and runs (mock routine-detail.html). */
export default async function AiAgentRoutine({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  return <RoutineDetailPage surface="agency" slug={slug} id={id} />;
}
