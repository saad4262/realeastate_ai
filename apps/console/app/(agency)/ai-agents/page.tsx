import { AgentsDirectoryPage, type SP } from '@/components/ai-agents/pages';

export const dynamic = 'force-dynamic';

/** Agency console → AI Agents: one agent per skill (mock agents-directory.html). */
export default function AiAgents({ searchParams }: { searchParams: SP }) {
  return <AgentsDirectoryPage surface="agency" searchParams={searchParams} />;
}
