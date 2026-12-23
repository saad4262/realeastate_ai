import { AgentsDirectoryPage, type SP } from '@/components/ai-agents/pages';

export const dynamic = 'force-dynamic';

/** Agent console → AI Agents: one agent per skill (mock agents-directory.html). */
export default function AiAgents({ searchParams }: { searchParams: SP }) {
  return <AgentsDirectoryPage surface="agent" searchParams={searchParams} />;
}
