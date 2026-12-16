import { describe, expect, it } from 'vitest';
import { CONSUMER_SKILL_OF_TOOL, type ConsumerSkillBlock, type ConsumerSkillKey } from '@repo/core/consumer-skills/catalog';
import { dispatchTool, PROPERTY_CHAT_TOOLS, type ToolContext } from './index';

/**
 * ADR 0080 §5: a chat tool whose consumer skill is off is refused before it reads anything. Every reader
 * here throws, so a refusal that let the tool run would fail loudly instead of passing quietly.
 */
function ctx(blocks: [ConsumerSkillKey, ConsumerSkillBlock][]): ToolContext {
  const boom = () => {
    throw new Error('the tool ran');
  };
  return {
    db: {} as ToolContext['db'],
    resolvePlace: boom,
    search: boom,
    getListing: boom,
    nearbyMarket: boom,
    recentSales: boom,
    places: new Map(),
    skillBlocks: new Map(blocks),
    dueDiligence: async () => null,
    research: async () => null, inspections: async () => null, discover: async () => ({ found: false, reason: 'signed_out', note: '' }), opportunities: async () => { throw new Error('not in this test'); }, own: async () => null, addressOf: async () => null, draftMessage: async () => ({ error: 'not in this test' }), proposalSecret: null, floorplan: async () => null, development: async () => null, visualSearch: async () => ({ found: false, note: "not in this test", page: "/look" }),
    nearbyPlaces: boom,
    scheduling: { state: 'signed_out' },
  };
}

describe('the consumer skill gate on the property chat (ADR 0080)', () => {
  it('maps only tools the guide actually has', () => {
    const names = PROPERTY_CHAT_TOOLS.map((t) => t.name);
    for (const tool of Object.keys(CONSUMER_SKILL_OF_TOOL)) expect(names).toContain(tool);
  });

  it('refuses a tool whose skill the buyer switched off, saying where to turn it back on', async () => {
    const out = await dispatchTool('search_listings', { channel: 'sale', suburb: 'Pakenham' }, ctx([['property_search', 'switched_off']]));
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out.result)).toContain('switched off in your Agents');
  });

  it('refuses a tool whose skill the platform paused', async () => {
    const out = await dispatchTool('recent_sales', { suburb: 'Pakenham' }, ctx([['suburb_insights', 'paused']]));
    expect(JSON.stringify(out.result)).toContain('paused for everyone');
  });

  it('leaves "needs an account" to the scheduling tool, which already says how to sign in', async () => {
    const out = await dispatchTool('draft_schedule', { cadence: 'daily' }, ctx([['smart_alerts', 'needs_account']]));
    expect(out.result).toMatchObject({ needsSignIn: true });
    expect(out.result).not.toHaveProperty('skillOff');
  });

  it('with Tasks off, points a plain "email me new homes" at the alert, unless alerts are off too or it is an agent’s chat', async () => {
    const told = async (c: ToolContext) => JSON.stringify((await dispatchTool('draft_task', {}, c)).result);
    expect(await told(ctx([['tasks', 'switched_off']]))).toContain('draft_schedule now');
    expect(await told(ctx([['tasks', 'switched_off'], ['smart_alerts', 'switched_off']]))).not.toContain('draft_schedule');
    expect(await told({ ...ctx([['tasks', 'switched_off']]), agent: 'tasks' })).not.toContain('draft_schedule');
  });

  it('never refuses the way to stop an alert', async () => {
    const out = await dispatchTool('cancel_schedule', {}, ctx([['smart_alerts', 'switched_off']]));
    expect(JSON.stringify(out.result)).not.toContain('switched off in your Agents');
  });
});

describe('an agent keeps to its own work (ADR 0113)', () => {
  const as = (agent: ConsumerSkillKey, blocks: [ConsumerSkillKey, ConsumerSkillBlock][] = []): ToolContext => ({ ...ctx(blocks), agent });
  const refused = (out: { result?: unknown }) => JSON.stringify(out.result).includes('notThisAgent');

  it("refuses another agent's tool, naming whose it is, before the tool reads anything", async () => {
    const out = await dispatchTool('recent_sales', { suburb: 'Pakenham' }, as('comparison'));
    expect(out).toMatchObject({ isError: true, result: { notThisAgent: true } });
    expect(JSON.stringify(out.result)).toContain("Suburb AI's work, not Comparison AI's");
  });

  it('lets it use its own tool and the helpers, and the guide use all of them', async () => {
    for (const tool of PROPERTY_CHAT_TOOLS.map((t) => t.name)) {
      const mine = CONSUMER_SKILL_OF_TOOL[tool] === 'comparison' || ['resolve_location', 'search_listings', 'get_listing', 'cancel_schedule', 'draft_task'].includes(tool);
      // `{}` is a bad input for most tools: past the gate they answer about the input, which is enough to tell.
      const out = await dispatchTool(tool, {}, as('comparison')).catch(() => ({ result: 'ran' }));
      expect(refused(out), tool).toBe(!mine);
      expect(refused(await dispatchTool(tool, {}, ctx([])).catch(() => ({ result: 'ran' }))), tool).toBe(false);
    }
  });

  it('ADR 0115: an agent schedules only its own steps; one with none cannot; Scheduled tasks sets up anything', async () => {
    const task = { name: 'Daily', suburb: 'Pakenham', state: 'VIC', cadence: 'daily', atTime: '06:00' };
    const draft = (agent: ConsumerSkillKey, sections: string[], blocks: [ConsumerSkillKey, ConsumerSkillBlock][] = []) => dispatchTool('draft_task', { ...task, sections }, { ...as(agent, blocks), proposalSecret: 's' });
    expect((await draft('discovery', ['new_homes'])).actingDraft).toBeDefined();
    const other = await draft('suburb_insights', ['sold', 'new_homes']);
    expect(other.actingDraft).toBeUndefined();
    expect(other.result).toMatchObject({ canReport: ['What sold', 'Suburb figures'] });
    expect(JSON.stringify((await draft('renovation', ['new_homes'])).result)).toContain('cannot be put on a schedule');
    expect((await draft('tasks', ['sold', 'new_homes', 'compare'])).actingDraft).toBeDefined();
    expect(JSON.stringify((await draft('discovery', ['for_you'], [['personal_profile', 'switched_off']])).result)).toContain('Personal Property AI');
    const rule = { trigger: 'price_reduced', scope: 'watched', action: 'tell' };
    for (const [agent, may] of [['tasks', true], ['property_monitor', true], ['comparison', false]] as const)
      expect(Boolean((await dispatchTool('draft_automation', rule, { ...as(agent), proposalSecret: 's' })).actingDraft), agent).toBe(may);
  });

  it('ADR 0115: their own records need a sign-in, carry the page as a button, and watching is only ever a card', async () => {
    const own = async () => ({ lines: ['1 Oak Road, Pakenham VIC, watched since 1 December 2026'], note: 'n', page: { href: '/account/watching', label: 'Open Watching' } });
    expect((await dispatchTool('my_watching', {}, as('property_monitor'))).result).toMatchObject({ needsSignIn: true });
    expect(await dispatchTool('my_watching', {}, { ...as('property_monitor'), own })).toMatchObject({ result: { records: [expect.stringContaining('Oak Road')] }, pageLink: { href: '/account/watching' } });
    const id = '00000000-0000-4000-8000-000000000001';
    const ready = { ...as('property_monitor'), proposalSecret: 's', addressOf: async () => '1 Oak Road, Pakenham' };
    expect((await dispatchTool('watch_address', { listingId: id }, ready)).actingDraft).toMatchObject({ kind: 'watch', title: 'Watch 1 Oak Road, Pakenham' });
    expect((await dispatchTool('watch_address', { listingId: id }, { ...ready, addressOf: async () => null })).actingDraft).toBeUndefined();
    expect((await dispatchTool('watch_address', {}, ready)).isError).toBe(true);
    expect((await dispatchTool('watch_address', { listingId: id }, { ...ready, agent: 'comparison' })).result).toMatchObject({ notThisAgent: true });
  });

  it('a helper whose own skill is off stays off', async () => {
    const out = await dispatchTool('search_listings', { channel: 'sale', suburb: 'Pakenham' }, as('comparison', [['property_search', 'switched_off']]));
    expect(out.result).toMatchObject({ skillOff: true });
  });
});
