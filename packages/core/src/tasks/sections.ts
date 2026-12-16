import { z } from 'zod';
import { auStateSchema, propertyTypeSchema } from '../listings/listing-schema';
import { auTimezoneSchema, sendAtMinuteSchema, sendOnWeekdaySchema } from '../schedules/schedule-schema';
import type { SavedSearchQuery } from '../listings/search-url';
import { isConsumerSkillKey, SCHEDULING_SKILLS, type ConsumerSkillKey } from '../consumer-skills/catalog';

/**
 * Tasks (ADR 0080, C8 decisions 5–7; mock docs/mocks/consumer-acting.html#tasks): research done once or on a schedule,
 * on the Smart Alerts runner. A report is made of sections from this fixed list, up to four, every figure in them from
 * SQL; each section is one agent's step (ADR 0114). Pure — the contract and the words.
 */

export const TASK_SECTIONS = ['new_homes', 'sold', 'price_reduced', 'long_campaign', 'suburb_figures', 'open_homes', 'watched', 'compare', 'for_you'] as const;
export type TaskSection = (typeof TASK_SECTIONS)[number];

export const COMPARE_ORDERS = ['newest', 'price_asc', 'price_desc', 'reduced'] as const;
export type CompareOrder = (typeof COMPARE_ORDERS)[number];
export const COMPARE_ORDER_TEXT: Record<CompareOrder, string> = { newest: 'newest first', price_asc: 'lowest price first', price_desc: 'highest price first', reduced: 'latest price cut first' };

/** One step as it is stored: a section's key, or `compare` with how many homes and in what order. */
export const taskStepSchema = z.union([
  z.enum(TASK_SECTIONS).exclude(['compare']),
  z.object({ key: z.literal('compare'), count: z.number().int().min(2).max(10).default(5), order: z.enum(COMPARE_ORDERS).default('newest') }).strict(),
]);
export type TaskStep = z.infer<typeof taskStepSchema>;

export const stepKey = (step: TaskStep): TaskSection => (typeof step === 'string' ? step : step.key);
/** "What sold" / "Up to 5 homes side by side, newest first". */
export const stepText = (step: TaskStep): string =>
  typeof step === 'string' ? TASK_SECTION_TEXT[step].pick : `Up to ${step.count} homes side by side, ${COMPARE_ORDER_TEXT[step.order]}`;

export const MAX_TASK_SECTIONS = 4;
export const TASK_CADENCES = ['once', 'daily', 'weekly'] as const;

export const TASK_SECTION_TEXT: Record<TaskSection, { title: string; pick: string; needs: 'suburb' | 'area' | 'nothing'; agent: ConsumerSkillKey }> = {
  new_homes: { title: 'New homes for your search', pick: 'New homes for my search', needs: 'area', agent: 'property_search' },
  sold: { title: 'What sold', pick: 'What sold', needs: 'suburb', agent: 'suburb_insights' },
  price_reduced: { title: 'Price reductions', pick: 'Price reductions', needs: 'area', agent: 'opportunities' },
  long_campaign: { title: 'On the market 60+ days', pick: 'Long campaigns', needs: 'area', agent: 'opportunities' },
  suburb_figures: { title: 'The suburb on this site', pick: 'Suburb figures', needs: 'suburb', agent: 'suburb_insights' },
  open_homes: { title: 'Open homes in the next 7 days', pick: 'Open homes, next 7 days (my search and shortlist)', needs: 'nothing', agent: 'inspection_planner' },
  watched: { title: 'At the addresses you watch', pick: 'My watched addresses', needs: 'nothing', agent: 'property_monitor' },
  compare: { title: 'Homes side by side', pick: 'Homes side by side', needs: 'area', agent: 'comparison' },
  for_you: { title: 'New suggestions for you', pick: 'New suggestions from my profile', needs: 'nothing', agent: 'discovery' },
};

/** The steps a task set up in this agent's own chat may have (ADR 0115): its own, and for Discovery new homes in a place too. */
export const agentSections = (agent: ConsumerSkillKey): TaskSection[] =>
  TASK_SECTIONS.filter((s) => SCHEDULING_SKILLS.has(agent) || TASK_SECTION_TEXT[s].agent === agent || (agent === 'discovery' && s === 'new_homes'));

/** Steps under the agent that does them, agents in the order they first appear. */
export function stepsByAgent<S extends TaskStep | TaskSection>(steps: readonly S[]): { agent: ConsumerSkillKey; steps: S[] }[] {
  const agentOf = (s: TaskStep | TaskSection) => TASK_SECTION_TEXT[typeof s === 'string' ? s : s.key].agent;
  return [...new Set(steps.map(agentOf))].map((agent) => ({ agent, steps: steps.filter((s) => agentOf(s) === agent) }));
}

/** Sections that report what HAPPENED; the others describe what stands. A run is "news" when one of these has a row. */
export const NEWS_SECTIONS: ReadonlySet<TaskSection> = new Set(['new_homes', 'sold', 'price_reduced', 'open_homes', 'watched', 'for_you']);

/** Where a task looks: a search's filters, stored as the frozen query a saved search uses. */
export const taskAreaSchema = z
  .object({
    suburb: z.string().trim().min(1).max(80).optional(),
    state: auStateSchema.optional(),
    channel: z.enum(['sale', 'rent']).default('sale'),
    priceTo: z.number().int().positive().max(100_000_000).optional(),
    bedrooms: z.number().int().min(0).max(20).optional(),
    propertyType: propertyTypeSchema.optional(),
  })
  .strict();
export type TaskArea = z.infer<typeof taskAreaSchema>;

export const taskInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    area: taskAreaSchema,
    sections: z.array(taskStepSchema).min(1, 'Choose at least one thing for the report').max(MAX_TASK_SECTIONS, `Up to ${MAX_TASK_SECTIONS} things in one report`),
    cadence: z.enum(TASK_CADENCES),
    sendAtMinute: sendAtMinuteSchema,
    sendOnWeekday: sendOnWeekdaySchema.optional(),
    timezone: auTimezoneSchema,
    skipEmpty: z.boolean().default(true),
    /** What the buyer asked for, in their own words; empty when they used the form. */
    prompt: z.string().trim().max(500).default(''),
    /** The agent whose own chat set it up (ADR 0115). */
    agentKey: z.string().refine(isConsumerSkillKey).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const keys = v.sections.map(stepKey);
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Each section once', path: ['sections'] });
    if (v.cadence === 'weekly' && v.sendOnWeekday === undefined) ctx.addIssue({ code: 'custom', message: 'Choose the day of the week', path: ['sendOnWeekday'] });
    const own = v.agentKey && isConsumerSkillKey(v.agentKey) ? agentSections(v.agentKey) : null;
    for (const s of keys) {
      if (own && !own.includes(s)) ctx.addIssue({ code: 'custom', message: `“${TASK_SECTION_TEXT[s].pick}” is another agent’s work`, path: ['sections'] });
      const needs = TASK_SECTION_TEXT[s].needs;
      if (needs === 'suburb' && !v.area.suburb) ctx.addIssue({ code: 'custom', message: `“${TASK_SECTION_TEXT[s].pick}” needs a suburb`, path: ['area', 'suburb'] });
      if (needs === 'area' && !v.area.suburb && !v.area.state) ctx.addIssue({ code: 'custom', message: `“${TASK_SECTION_TEXT[s].pick}” needs a suburb or a state`, path: ['area'] });
    }
  });
export type TaskInput = z.infer<typeof taskInputSchema>;

/** The area as the saved-search query the runner stores and the claim parses. Pure. */
export function areaQuery(area: TaskArea): SavedSearchQuery {
  return {
    ...(area.suburb ? { suburb: area.suburb } : {}),
    ...(area.state ? { state: area.state } : {}),
    channel: area.channel,
    ...(area.priceTo !== undefined ? { priceTo: area.priceTo } : {}),
    ...(area.bedrooms !== undefined ? { bedrooms: area.bedrooms } : {}),
    ...(area.propertyType ? { propertyType: area.propertyType } : {}),
  };
}

/** The stored sections, read back defensively: a row this version cannot read reports nothing rather than guessing. */
export function readSections(raw: unknown): TaskStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s) => taskStepSchema.safeParse(s).data ?? []).slice(0, MAX_TASK_SECTIONS);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function timeText(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** "Every Monday, 7:00 am" / "Every day, 7:00 am" / "Once, 7:00 am". Pure. */
export function whenText(t: { cadence: string; sendAtMinute: number; sendOnWeekday?: number | null }): string {
  const at = timeText(t.sendAtMinute);
  if (t.cadence === 'weekly' && t.sendOnWeekday !== null && t.sendOnWeekday !== undefined) return `Every ${WEEKDAYS[t.sendOnWeekday]}, ${at}`;
  if (t.cadence === 'once') return `Once, ${at}`;
  return `Every day, ${at}`;
}

// ── the paragraph at the top (decision 7): the Smart Alerts rule, and C5's verdict rule ──

/** A number in digits, or a counting word: the paragraph is handed no figures and may not invent one. */
const COUNTING = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|couple|pair|single|several|handful|first|second|third|half|double|triple)\b/i;

export function taskSummaryPasses(text: string, passesVerdictRule: (t: string) => boolean): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= 400 && !COUNTING.test(t) && passesVerdictRule(t);
}

export function taskTemplateSummary(name: string, hasNews: boolean): string {
  return hasNews ? `Your report “${name}” is below.` : `Nothing new for “${name}” since the last report.`;
}
