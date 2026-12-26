import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@repo/db';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { workflowAiAllowed } from '../workflows/decide';
import { SOCIAL_INTENTS, type SocialIntent } from './inbox';

/**
 * Reading a social message for intent (ADR 0115), the way "AI understands" reads an enquiry (ADR 0078): the model
 * returns a word — selling, buying, renting, other, or not sure — never a number, never a reply (#4, #7). Run by the
 * minute tick, a few at a time; every call metered to ai_run (#3) under the background AI's daily cap.
 */

export const SOCIAL_UNDERSTAND_FEATURE = 'social:understand';
const CLAIM_MINUTES = 10;
const WINDOW_HOURS = 48;

export const socialIntentAnswerSchema = z.object({
  intent: z.enum([...SOCIAL_INTENTS, 'not_sure']).catch('not_sure'),
});
export type SocialIntentAnswer = z.infer<typeof socialIntentAnswerSchema>;

/** packages/ai's model call; null on a server without AI. */
/** `signal`: the minute tick's stop — the call is cut there and the message left for the next tick. */
export type SocialClassifier = (input: { text: string; agencyId: string; signal?: AbortSignal }) => Promise<SocialIntentAnswer>;

export type SocialUnderstandReport = { off: number; claimed: number; done: number; skipped: number; failed: number };

export async function runSocialUnderstanding(db: Db, classifier: SocialClassifier | null, now = new Date(), limit = 10, env: NodeJS.ProcessEnv = process.env, signal?: AbortSignal): Promise<SocialUnderstandReport> {
  const report: SocialUnderstandReport = { off: 0, claimed: 0, done: 0, skipped: 0, failed: 0 };
  const nowIso = now.toISOString();
  const since = new Date(now.getTime() - WINDOW_HOURS * 3_600_000).toISOString();
  if (!classifier) {
    const off = await db.execute<{ id: string }>(sql`
      update social_message set intent_status = 'off', intent_at = ${nowIso}::timestamptz
      where intent_status is null and created_at > ${since}::timestamptz returning id`);
    report.off = off.length;
    return report;
  }
  const claimed = await db.execute<{ id: string; agency_id: string; text: string }>(sql`
    update social_message m set intent_at = ${nowIso}::timestamptz
    where m.id in (
      select x.id from social_message x
      where x.intent_status is null and x.created_at > ${since}::timestamptz
        and (x.intent_at is null or x.intent_at < ${nowIso}::timestamptz - make_interval(mins => ${CLAIM_MINUTES}))
        and x.agency_id not in ${SUSPENDED_AGENCY_IDS}
      order by x.created_at
      limit ${limit}
      for update skip locked)
    returning m.id, m.agency_id, m.text`);
  report.claimed = claimed.length;
  for (const [i, m] of claimed.entries()) {
    // The tick ran out of time: this message and the rest are released, not failed, so the next tick reads them.
    const release = async () => {
      const rest = claimed.slice(i).map((r) => sql`${r.id}::uuid`);
      await db.execute(sql`update social_message set intent_at = null where intent_status is null and id in (${sql.join(rest, sql`, `)})`);
      report.skipped += rest.length;
    };
    if (signal?.aborted) {
      await release();
      break;
    }
    const mark = (status: string, intent: SocialIntent | null = null) =>
      db.execute(sql`update social_message set intent_status = ${status}, intent = ${intent}, intent_at = ${nowIso}::timestamptz where id = ${m.id} and agency_id = ${m.agency_id}`);
    if (!(await workflowAiAllowed(db, m.agency_id, env, now))) {
      await mark('budget');
      report.skipped++;
      continue;
    }
    try {
      const answer = socialIntentAnswerSchema.parse(await classifier({ text: m.text, agencyId: m.agency_id, ...(signal ? { signal } : {}) }));
      await (answer.intent === 'not_sure' ? mark('not_sure') : mark('done', answer.intent));
      report.done++;
    } catch (err) {
      if (signal?.aborted) {
        await release();
        break;
      }
      console.error('[social] understanding failed', m.id, err instanceof Error ? err.message : err);
      await mark('failed');
      report.failed++;
    }
  }
  return report;
}
