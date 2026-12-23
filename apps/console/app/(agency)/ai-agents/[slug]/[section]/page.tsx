import { notFound } from 'next/navigation';
import { AgentSectionPage, isAgentSection } from '@/components/ai-agents/pages';

export const dynamic = 'force-dynamic';

/** Agency console → AI Agents → an agent's View All: upcoming, scheduled, reminders or routines. */
export default async function AiAgentSection({ params }: { params: Promise<{ slug: string; section: string }> }) {
  const { slug, section } = await params;
  if (!isAgentSection(section)) notFound();
  return <AgentSectionPage surface="agency" slug={slug} section={section} />;
}
