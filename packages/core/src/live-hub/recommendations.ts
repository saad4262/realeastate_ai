import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { listOpportunities, type OpportunityView } from '../opportunities/opportunities';
import { agentOfOpportunity, priorityOf, PRIORITY_ORDER, type HubAgentKey, type HubPriority } from './agents';

/**
 * LIVE HUB's "AI Recommendations" (ADR 0130): the person's open opportunities (ADR 0054), with the design's priority
 * and the agent that found them. Every sentence is the opportunity's own template over SQL facts. One statement.
 */
export type HubRecommendation = OpportunityView & { priority: HubPriority; agent: HubAgentKey };

export async function listHubRecommendations(db: Db, actor: Actor, opts: { limit?: number } = {}): Promise<{ rows: HubRecommendation[]; total: number }> {
  const list = await listOpportunities(db, actor, { limit: opts.limit ?? 50 });
  const rows = list.rows
    .map((o) => ({ ...o, priority: priorityOf(o.kind), agent: agentOfOpportunity(o.kind) }))
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || b.createdAt.getTime() - a.createdAt.getTime());
  return { rows, total: list.total };
}
