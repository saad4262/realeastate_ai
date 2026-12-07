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
