import { NextResponse, type NextRequest } from 'next/server';
import { answerHelp } from '@repo/ai/help-bot';
import { helpReplyLinks, helpRequestSchema } from '@repo/core/help/pages';
import { buildBuyerHelpGuide, buyerHelpHrefs, buyerHelpPageContext } from '@repo/core/help/buyer';
import { aiBudgetAllows } from '@repo/core/ai-budget';
import { apiError } from '@repo/core/http/api-error';
import { getWebDb } from '../../../lib/db';
import { rateLimiter } from '../../../lib/rate-limit';

/**
 * The help centre's assistant: one answer from the help bot (ADR 0088) with the buyer site's guide. Public and
 * anonymous, like the help centre itself, so it is held by the IP limit, a daily cap and the platform's AI budget.
 * Outside the middleware matcher on purpose: no session round trip, so `ai_run` has no user on it. Nothing said is stored.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const limits = rateLimiter('help', { perMinute: 6, dailyCapEnv: 'AI_HELP_DAILY_CAP', dailyCapDefault: 1000 });
const RESTING = 'Help chat is resting for today. The articles still have everything.';

export async function POST(request: NextRequest) {
  if (limits.overLimit(request)) return apiError(429, 'That is a lot of questions at once. Wait a minute and try again.');
  const parsed = helpRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(400, 'That message could not be read.');

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return apiError(503, 'Help chat is not set up on this server.');
  if (limits.overDailyCap()) return apiError(503, RESTING);

  const db = getWebDb();
  try {
    if (!(await aiBudgetAllows(db))) return apiError(503, RESTING);
    const text = await answerHelp(
      { apiKey, db },
      {
        audience: 'buyer',
        guide: buildBuyerHelpGuide(),
        page: buyerHelpPageContext(parsed.data.path),
        role: 'visitor',
        messages: parsed.data.messages,
        userId: null,
        agencyId: null,
      },
    );
    if (!text) return apiError(502, 'I could not answer that one. Try asking another way.');
    return NextResponse.json({ text, links: helpReplyLinks(text, buyerHelpHrefs()) }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    console.error('[help] answer failed', err instanceof Error ? err.message : 'unknown');
    return apiError(503, 'Help chat is not available right now. Please try again.');
  }
}
