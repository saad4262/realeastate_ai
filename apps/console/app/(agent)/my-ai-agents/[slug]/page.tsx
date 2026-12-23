import { AgentPage, type SP } from '@/components/ai-agents/pages';

export const dynamic = 'force-dynamic';

/** Agent console → AI Agents → one agent: its chat and its Intelligence (mock agent-open.html). */
export default async function AiAgent({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  return <AgentPage surface="agent" slug={slug} searchParams={searchParams} />;
}
