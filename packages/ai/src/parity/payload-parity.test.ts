import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import { createAgentMessageWriter, createTaskSummaryWriter } from '../pipelines/acting';
import { writeAlertSummary } from '../pipelines/alert-summary';
import { createContactSummarizer } from '../pipelines/contact-summary';
import { createDueDiligenceWriter } from '../pipelines/due-diligence';
import { answerHelp } from '../pipelines/help-bot';
import { createInspectionSummaryWriter } from '../pipelines/inspection-summary';
import { createLeadUnderstander } from '../pipelines/lead-understand';
import { createPropertySummarizer } from '../pipelines/property-summary';
import { createReplyAssist } from '../pipelines/reply-assist';
import { createResearchWriter } from '../pipelines/research';
import { createSearchUnderstander } from '../pipelines/search-understand';
import { createSkillWriter } from '../pipelines/skills';
import { createWorkflowDecider } from '../pipelines/workflow-decide';
import { createWorkflowDraftWriter } from '../pipelines/workflow-draft';
import { createDocumentReader } from '../pipelines/document-read';
import { createFloorplanReader } from '../pipelines/floorplan';
import { createColumnMapper, createRowCleaner } from '../pipelines/import-assist';
import { createRenovationPlanner, createRoomReader } from '../pipelines/renovation';
import { ENV_PROFILES, recordingClient, type ScriptedMessage } from './recording-client';
import type { ResolvedPlace } from '@repo/core/geo/schema';
import type { PublicListing } from '@repo/core/listings';
import { issueHandle, type HandleMap, type ToolOutcome } from '@repo/core/assistant';
import { runPropertyChat, runPropertyChatLegacy } from '../pipelines/property-chat';
import { runAssistantTurn, runAssistantTurnLegacy, type AssistantDeps } from '../pipelines/assistant';
import { ASSISTANT_TOOLS } from '../tools/assistant-tools';
import type { ToolContext } from '../tools';

/**
 * Payload parity: every pipeline's requests, exactly as handed to the SDK, under each env profile.
 *
 * The snapshots were written from the code BEFORE the llm.ts adapter existed. Moving a pipeline onto the
 * adapter must leave its snapshot untouched: that is the proof the move changed how a request is built
 * and not what is sent (cache breakpoints, effort, thinking, betas, fallbacks, tools, messages).
 *
 * A snapshot that changes is a change to what reaches the model. Update it (`vitest -u`) only on purpose.
 */

const db = { insert: () => ({ values: async () => undefined }) } as unknown as Db;
const deps = (client: ReturnType<typeof recordingClient>['client'], env: NodeJS.ProcessEnv) => ({ apiKey: 'parity', db, client, env });

type Case = { name: string; run: (c: ReturnType<typeof recordingClient>['client'], env: NodeJS.ProcessEnv) => Promise<unknown>; script?: () => ScriptedMessage[] };

const records = [
  { ref: 'R1', text: 'Now: For sale since 23 Sept 2026. Offers over $720,000.' },
  { ref: 'K1', text: 'Checklist: Get the seller disclosure statement.' },
];

/** Group A: one request, text or JSON out. */
const GROUP_A: Case[] = [
  {
    name: 'acting: agent message',
    run: (client, env) =>
      createAgentMessageWriter(deps(client, env))({ address: '1 Example St', agencyName: 'Harbour Realty', listingFacts: ['3 bed', '2 bath'], buyerWords: 'Is it near a school?', latest: 'Open Saturday' }, { userId: 'u1' }),
  },
  {
    name: 'acting: task summary',
    run: (client, env) =>
      createTaskSummaryWriter(deps(client, env))({ taskName: 'Suburb watch', suburb: 'Pakenham', sections: [{ title: 'New listings', hasSomething: true }] }, { runId: 'r1', userId: 'u1' }),
  },
  {
    name: 'alert-summary',
    run: (client, env) =>
      writeAlertSummary({
        apiKey: 'parity',
        client,
        env,
        facts: { description: '3+ bed homes to rent in Pakenham', matched: 12, newCount: 2, listings: [{ headline: 'Near the reserve', address: '12 Example St, Pakenham VIC', price: '$700 a week', specs: '3 bed' }] },
        track: async () => undefined,
        runId: 'run-1',
        userId: 'u1',
      }),
  },
  { name: 'contact-summary', run: (client, env) => createContactSummarizer(deps(client, env))({ lines: ['TEXT FROM THEM: Is Saturday still on?'], agencyId: 'a1', userId: 'u1' }) },
  { name: 'due-diligence', run: (client, env) => createDueDiligenceWriter(deps(client, env))({ address: '8 Example Court', records, wantQuestions: true }) },
  {
    name: 'help-bot',
    run: (client, env) =>
      answerHelp(deps(client, env), {
        guide: '- Skills (/skills): switches.',
        page: { pattern: '/skills', name: 'Skills', what: 'Your switches.', tab: 'Automations' },
        role: 'agent',
        messages: [
          { role: 'user', text: 'one' },
          { role: 'assistant', text: 'two' },
          { role: 'user', text: 'where do I turn on bulk email' },
        ],
        userId: 'u1',
        agencyId: 'a1',
      }),
  },
  { name: 'inspection-summary', run: (client, env) => createInspectionSummaryWriter(deps(client, env))({ records: [{ ref: 'N1', text: '7 Test Road. Marked Issue: Cracks.' }] }) },
  { name: 'lead-understand', run: (client, env) => createLeadUnderstander(deps(client, env))({ text: 'We want to buy a 3 bed in Berwick under 800k', agencyId: 'a1', userId: 'u1' }) },
  {
    name: 'property-summary',
    run: (client, env) =>
      createPropertySummarizer(deps(client, env))({
        records: [{ ref: 'P', tab: 'overview' as const, label: 'Property', text: 'The property: 12/1A Rogers Street.' }],
        agencyId: 'a1',
        userId: 'u1',
      }),
  },
  {
    name: 'reply-assist: summarizer',
    run: (client, env) =>
      createReplyAssist(deps(client, env)).summarizer({ messages: [{ n: 1, from: 'contact' as const, name: 'Priya', at: '2026-10-27T21:05:00Z', text: 'Could we see it Saturday?' }], agencyId: 'a1', userId: 'u1' }),
  },
  {
    name: 'reply-assist: drafter',
    run: (client, env) =>
      createReplyAssist(deps(client, env)).drafter({
        messages: [{ n: 1, from: 'contact' as const, name: 'Priya', at: '2026-10-27T21:05:00Z', text: 'Could we see it Saturday?' }],
        tone: 'short',
        instruction: 'offer Saturday',
        contactFirstName: 'Priya',
        agentName: 'Sarah',
        agencyId: 'a1',
        userId: 'u1',
      }),
  },
  { name: 'research', run: (client, env) => createResearchWriter(deps(client, env))({ kind: 'suburb', subject: 'Pakenham VIC', records }) },
  { name: 'search-understand', run: (client, env) => createSearchUnderstander(deps(client, env))({ text: 'family home with a pool in berwick' }) },
  {
    name: 'skills',
    run: (client, env) =>
      createSkillWriter(deps(client, env))({
        handler: 'morning_brief' as const,
        tier: 'summary' as const,
        instructions: 'Lead with appointments.',
        records: [{ ref: 'A1', text: 'Appraisal with Tom' }],
        today: 'Monday 6 October',
        runId: 'r1',
        userId: 'u1',
        agencyId: 'a1',
      }),
  },
  {
    name: 'workflow-decide',
    run: (client, env) =>
      createWorkflowDecider(deps(client, env))({ question: 'Sell, buy or rent?', choices: ['Sell', 'Buy', 'Rent'], text: 'We want to sell our 3-bed.', agencyId: 'a1', userId: 'u1' }),
  },
  {
    name: 'workflow-draft',
    run: (client, env) =>
      createWorkflowDraftWriter(deps(client, env))({
        instructions: 'Thank them and ask when they could inspect.',
        facts: { contactName: 'Sara Khan', contactFirstName: 'Sara', listingAddress: '1 George St, Ryde', agentName: 'Omar', agencyName: 'Harbour Realty' },
        workflowName: 'Welcome',
        agencyId: 'a1',
        userId: 'u1',
      }),
  },
];

function suite(group: string, cases: Case[]) {
  describe(group, () => {
    for (const c of cases) {
      describe(c.name, () => {
        it.each(ENV_PROFILES)('%s', async (_profile, env) => {
          const rec = recordingClient(c.script?.() ?? []);
          // The answer is not the point; a pipeline that throws on a scripted answer has already sent its request.
          await c.run(rec.client, env).catch(() => undefined);
          expect(rec.calls.length).toBeGreaterThan(0);
          expect(rec.canonicalCalls()).toMatchSnapshot();
        });
      });
    }
  });
}

suite('group A — one request', GROUP_A);

const PDF = { bytes: new Uint8Array([37, 80, 68, 70]), mimeType: 'application/pdf' as const, documentId: 'doc-1', agencyId: 'a1', userId: 'u1' };
const who = { importId: 'imp-1', agencyId: 'a1', userId: 'u1' };

/** Group B: images and documents. */
const GROUP_B: Case[] = [
  { name: 'floorplan', run: (client, env) => createFloorplanReader(deps(client, env))({ imageUrl: 'https://cdn.test/plan.png', agencyId: 'a1' }) },
  { name: 'renovation: planner', run: (client, env) => createRenovationPlanner(deps(client, env))({ request: 'new kitchen', rooms: ['kitchen', 'deck'] }) },
  { name: 'renovation: rooms', run: (client, env) => createRoomReader(deps(client, env))({ photoUrls: ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg'] }) },
  { name: 'document-read: pdf', run: (client, env) => createDocumentReader(deps(client, env)).read(PDF) },
  { name: 'document-read: photo', run: (client, env) => createDocumentReader(deps(client, env)).read({ ...PDF, mimeType: 'image/jpeg' }) },
];

/** Group C: structured output. */
const GROUP_C: Case[] = [
  {
    name: 'import-assist: column mapper',
    run: (client, env) => createColumnMapper(deps(client, env)).suggest({ headers: ['Name', 'Email', 'Mob'], samples: [['Xxxx', 'x@x.xxx', '9999 999 999']], ...who }),
  },
  {
    name: 'import-assist: row cleaner',
    run: (client, env) => createRowCleaner(deps(client, env)).clean({ rows: [{ rowNumber: 7, values: { email: 'jane @ x.com' }, problems: [] }], ...who }),
  },
];

suite('group B — images and documents', GROUP_B);
suite('group C — structured output', GROUP_C);

// ── Group D: the agent loops ───────────────────────────────────────────────────────────────────────
// Here the snapshot holds every request of every round, every event the person's screen receives, what is
// metered, and (for the assistant) the messages stored for the next turn's replay — so a move onto the adapter
// must leave the conversation itself, not only the first request, exactly as it was.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** Random ids and timings vary run to run; nothing else may. */
function stable(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(UUID, '<uuid>');
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k, v]) => k !== 'latencyMs' && v !== undefined).map(([k, v]) => [k, stable(v)]));
  }
  return value;
}

const thinking = (t: string) => ({ type: 'thinking', thinking: t, signature: `sig-${t.length}` });
const said = (t: string) => ({ type: 'text', text: t, citations: null });
const called = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input, caller: { type: 'direct' } });

const LISTING = {
  id: '00000000-0000-4000-8000-000000000001',
  propertyId: '00000000-0000-4000-8000-000000000901',
  address: '8 Henry St, Pakenham VIC 3810',
  suburb: 'Pakenham',
  state: 'VIC',
  postcode: '3810',
  channel: 'sale',
  headline: null,
  description: null,
  priceDisplay: null,
  priceFrom: 780_000,
  priceTo: null,
  rentPw: null,
  bedrooms: 3,
  bathrooms: 2,
  carSpaces: 2,
  propertyType: 'House',
  landAreaSqm: 450,
  latitude: -38.07,
  longitude: 145.48,
  distanceKm: null,
  agencyName: 'Saadiii',
  mainPhotoKey: null,
  agents: [],
  publishedAt: null,
} as unknown as PublicListing;

const PLACE = {
  placeId: null,
  formatted: 'Pakenham VIC 3810, Australia',
  unit: null,
  streetNumber: null,
  street: null,
  suburb: 'Pakenham',
  state: 'VIC',
  postcode: '3810',
  latitude: -38.0709,
  longitude: 145.4844,
  kind: 'locality',
} as unknown as ResolvedPlace;

function chatTools(): ToolContext {
  return {
    db: {} as Db,
    places: new Map(),
    skillBlocks: new Map(),
    dueDiligence: async () => null,
    research: async () => null,
    inspections: async () => null,
    discover: async () => ({ found: false, reason: 'signed_out', note: '' }),
    opportunities: async () => {
      throw new Error('not in parity');
    },
    own: async () => null, addressOf: async () => null, draftMessage: async () => ({ error: 'not in parity' }),
    proposalSecret: null,
    floorplan: async () => null,
    development: async () => null,
    visualSearch: async () => ({ found: false, note: 'not in parity', page: '/look' }),
    scheduling: { state: 'signed_out' },
    resolvePlace: async () => PLACE,
    search: async () => [LISTING],
    getListing: async () => LISTING,
    recentSales: async () => ({ rows: [], total: 0 }),
    nearbyMarket: async () => ({ listings: [], bySuburb: [], unpriced: 0 }),
    nearbyPlaces: async () => ({ error: 'not in parity' }),
  } as unknown as ToolContext;
}

const SEARCH = called('toolu_1', 'search_listings', { channel: 'sale', suburb: 'Pakenham', priceTo: 900_000, bedrooms: 3 });

function chatCase(name: string, script: () => ScriptedMessage[], request: Parameters<typeof runPropertyChat>[0]['request'], extra: Partial<Parameters<typeof runPropertyChat>[0]> = {}) {
  const run = async (env: NodeJS.ProcessEnv, loop = runPropertyChat) => {
    const rec = recordingClient(script());
    const tracked: unknown[] = [];
    const events: unknown[] = [];
    for await (const e of loop({
      apiKey: 'parity',
      client: rec.client,
      env,
      request,
      catalogue: { suburbs: ['Pakenham', 'Berwick'], propertyTypes: ['House', 'Unit'] },
      tools: chatTools(),
      track: async (row) => void tracked.push(row),
      ...extra,
    })) {
      events.push(e);
    }
    return stable({ requests: rec.canonicalCalls(), events, tracked });
  };
  it.each(ENV_PROFILES)(`property-chat: ${name} — %s`, async (_profile, env) => {
    const adapter = await run(env);
    expect(adapter).toMatchSnapshot();
    // The switch-back loop (LLM_AGENT_LOOP=legacy) must do exactly what the adapter loop does — and the switch must reach it.
    expect(await run(env, runPropertyChatLegacy)).toEqual(adapter);
    expect(await run({ ...env, LLM_AGENT_LOOP: 'legacy' })).toEqual(adapter);
  });
}

describe('group D — property-chat', () => {
  chatCase(
    'a search round, with history, slots, profile and homes on screen',
    () => [
      { content: [said('Let me look.'), SEARCH], stop_reason: 'tool_use' },
      { content: [said('One home fits.')], stop_reason: 'end_turn' },
    ],
    {
      message: '3 bed under 900k in Pakenham',
      turns: [
        { role: 'user', text: 'I want to buy' },
        { role: 'assistant', text: 'Where?', searches: [{ query: { channel: 'sale', suburb: 'Berwick' }, matched: 4, shown: 4 }] },
      ],
      slots: { channel: 'sale', suburb: 'Pakenham', bedrooms: 3 },
    } as Parameters<typeof runPropertyChat>[0]['request'],
    { profile: 'First home buyer, two kids.', onScreen: [{ id: LISTING.id, address: LISTING.address }] },
  );
  chatCase(
    'tool rounds run out and the last is made to answer in words',
    () => [1, 2, 3, 4, 5].map(() => ({ content: [SEARCH], stop_reason: 'tool_use' })),
    { message: 'keep searching', turns: [] } as Parameters<typeof runPropertyChat>[0]['request'],
  );
});

const CONTACT = 'aaaaaaaa-0000-4000-8000-000000000001';

function assistantDeps(over: Partial<AssistantDeps> = {}) {
  const finished: unknown[] = [];
  const tracked: unknown[] = [];
  const ran: unknown[] = [];
  const deps: AssistantDeps = {
    tools: () => ASSISTANT_TOOLS,
    claim: async () => ({
      conversationId: 'conv-1',
      seq: 2,
      handles: {},
      chatScope: null,
      // What an earlier turn stored, exactly as the API wrote it: thinking with its signature, citations: null, caller.
      history: [
        { role: 'user', content: [{ type: 'text', text: 'Earlier question' }] },
        { role: 'assistant', content: [thinking('earlier'), said('Looking.'), called('t0', 'find_contacts', { role: 'seller' })] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't0', content: '{"total":0}' }] },
        { role: 'assistant', content: [said('None yet.')] },
      ],
    }),
    selection: async () => [],
    cardUpdates: async () => ({ block: '', ids: [] }),
    unreport: async () => undefined,
    budget: async () => ({ allowed: true, message: null }),
    runTool: async (handles: HandleMap, name: string, input: unknown): Promise<ToolOutcome> => {
      ran.push({ name, input });
      const ref = issueHandle(handles, 'C', CONTACT);
      return {
        label: 'Looking up contacts…',
        result: { total: 1, contacts: [{ ref, name: 'Jane Buyer' }] },
        frame: { kind: 'contacts', total: 1, rows: [{ handle: ref, id: CONTACT, name: 'Jane Buyer', roles: [], assigneeName: 'you', archived: false }] },
      };
    },
    track: async (row) => void tracked.push(row),
    finish: async (_claim, turn) => void finished.push(turn),
    release: async () => undefined,
    ...over,
  };
  return { deps, finished, tracked, ran };
}

function assistantCase(name: string, script: () => ScriptedMessage[], over: Partial<AssistantDeps> = {}) {
  const run = async (env: NodeJS.ProcessEnv, loop = runAssistantTurn) => {
    const rec = recordingClient(script());
    const { deps, finished, tracked, ran } = assistantDeps(over);
    const events: unknown[] = [];
    for await (const e of loop({
      apiKey: 'parity',
      client: rec.client,
      deps,
      request: { message: 'Who are my buyers?', timeZone: 'Australia/Melbourne' },
      surface: 'agent',
      env,
      now: new Date('2026-10-06T03:00:00Z'),
    })) {
      events.push(e);
    }
    return stable({ requests: rec.canonicalCalls(), events, tracked, ran, finished });
  };
  it.each(ENV_PROFILES)(`assistant: ${name} — %s`, async (_profile, env) => {
    const adapter = await run(env);
    expect(adapter).toMatchSnapshot();
    expect(await run(env, runAssistantTurnLegacy)).toEqual(adapter);
    expect(await run({ ...env, LLM_AGENT_LOOP: 'legacy' })).toEqual(adapter);
  });
}

describe('group D — assistant', () => {
  assistantCase('a read round over replayed history, thinking kept', () => [
    { content: [thinking('which tool'), said('Let me look.'), called('t1', 'find_contacts', { role: 'buyer' })], stop_reason: 'tool_use', model: 'claude-sonnet-5-5' },
    { content: [said('You have one buyer.')], stop_reason: 'end_turn', model: 'claude-sonnet-5-5' },
  ]);
  assistantCase('the lookup limit is reached and the next request must answer in words', () =>
    Array.from({ length: 10 }, (_, i) => ({ content: [called(`t${i}`, 'find_contacts', { role: 'buyer' })], stop_reason: 'tool_use' })),
  );
  assistantCase(
    'a scoped chat',
    () => [{ content: [said('Here is a draft.')], stop_reason: 'end_turn' }],
    { claim: async () => ({ conversationId: 'conv-2', seq: 1, handles: {}, chatScope: 'email', history: [] }) },
  );
  assistantCase('a refusal', () => [{ content: [], stop_reason: 'refusal' }]);
});
