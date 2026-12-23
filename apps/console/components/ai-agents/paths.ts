/** Where AI Agents live on each console (ADR 0132): the agency's pages and the agent's own `my-` pages. */
export type AgentsSurface = 'agency' | 'agent';

export function agentsBase(surface: AgentsSurface): string {
  return surface === 'agency' ? '/ai-agents' : '/my-ai-agents';
}

/** The assistant home: where a chat opens in full. */
export function assistantHome(surface: AgentsSurface): string {
  return surface === 'agency' ? '/overview' : '/assistant';
}

export function calendarPath(surface: AgentsSurface): string {
  return surface === 'agency' ? '/calendar' : '/my-calendar';
}

export function contactPath(surface: AgentsSurface, id: string): string {
  return `${surface === 'agency' ? '/customers' : '/my-contacts'}/${id}`;
}

export function skillsPath(surface: AgentsSurface): string {
  return surface === 'agency' ? '/skills' : '/my-skills';
}
