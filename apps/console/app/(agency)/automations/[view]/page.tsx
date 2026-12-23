import { AutomationAgentPage } from '@/components/automation-agent/agent-pages';

/** The Automation Agent's pages (ADR 0131): upcoming, scheduled, reminders, routines. The body is shared by both consoles. */
export default async function Page({ params, searchParams }: { params: Promise<{ view: string }>; searchParams: Promise<{ q?: string; f?: string; open?: string }> }) {
  const [{ view }, sp] = await Promise.all([params, searchParams]);
  return <AutomationAgentPage surface="agency" view={view} q={typeof sp.q === 'string' ? sp.q : undefined} f={typeof sp.f === 'string' ? sp.f : undefined} open={typeof sp.open === 'string' ? sp.open : undefined} />;
}
