import type { AgentsSurface } from '../ai-agents/paths';

/** LIVE HUB runs on both consoles (ADR 0130, agent console 2026-12-25): the agency's pages and the agent's `my-` ones. */
export type HubSurface = AgentsSurface;

/** The agency path → the agent desk's page that does the same job. Longest prefix first, so /live-hub/x keeps its tail. */
const ON_AGENT_DESK: readonly (readonly [string, string])[] = [
  ['/settings/integrations', '/my-integrations'],
  ['/control-centre', '/my-control-centre'],
  ['/missed-calls', '/my-missed-calls'],
  ['/social-posts', '/my-social-posts'],
  ['/bulk-email', '/my-bulk-email'],
  ['/workflows', '/my-workflows'],
  ['/customers', '/my-contacts'],
  ['/live-hub', '/my-live-hub'],
  ['/overview', '/assistant'],
  ['/projects', '/my-projects'],
  ['/skills', '/my-skills'],
  ['/inbox', '/my-inbox'],
  ['/leads', '/my-leads'],
];

/** A hub link written as the agency's path, for this console. Any other path (or a full URL) is left as it is. */
export function hubHref(surface: HubSurface, path: string): string {
  if (surface === 'agency') return path;
  for (const [from, to] of ON_AGENT_DESK) {
    if (path === from || path.startsWith(`${from}/`) || path.startsWith(`${from}?`)) return to + path.slice(from.length);
  }
  return path;
}
