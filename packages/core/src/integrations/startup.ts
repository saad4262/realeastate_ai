import { tokenKeysFromEnv, TokenKeyError } from './crypto';

/**
 * What would make it unsafe to serve integrations in production (ADR 0020):
 *  - `INTEGRATIONS_STUB=1` — the pretend provider would hand out fake
 *    connections (it is also refused at runtime there; this refuses to boot);
 *  - no `INTEGRATION_TOKEN_KEY`, or one of the wrong shape — nothing could be
 *    connected, and stored tokens could not be read.
 *  - a provider's client id without its secret, or the other way round.
 * Outside production, only a malformed key or half a client is a problem.
 *
 * Messages name the variable, never its value.
 */
export function integrationStartupProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const production = env.NODE_ENV === 'production';
  const problems: string[] = [];
  if (production && env.INTEGRATIONS_STUB === '1') {
    problems.push('INTEGRATIONS_STUB=1 is set in production — remove it (it is a development-only pretend provider).');
  }
  // Half a client is a typo, not a choice: the provider would silently fall back.
  const pairs: [string, string][] = [
    ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'],
    ['ZOOM_OAUTH_CLIENT_ID', 'ZOOM_OAUTH_CLIENT_SECRET'],
    // ADR 0117.
    ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
    ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
    // ADR 0118.
    ['INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET'],
    ['LINKEDIN_ORG_CLIENT_ID', 'LINKEDIN_ORG_CLIENT_SECRET'],
    ['META_APP_ID', 'META_APP_SECRET'],
  ];
  for (const [a, b] of pairs) {
    if (Boolean(env[a]?.trim()) !== Boolean(env[b]?.trim())) problems.push(`${a} and ${b} must be set together (only one is).`);
  }
  try {
    const keys = tokenKeysFromEnv(env);
    if (!keys && production) {
      problems.push('INTEGRATION_TOKEN_KEY is missing — production needs its own key (docs/DEPLOY.md → Integrations).');
    }
  } catch (err) {
    problems.push(err instanceof TokenKeyError ? err.message : 'INTEGRATION_TOKEN_KEY could not be read.');
  }
  return problems;
}

/** Throws, naming every problem, so a misconfigured production server refuses to start. */
export function assertIntegrationStartup(env: NodeJS.ProcessEnv = process.env): void {
  const problems = integrationStartupProblems(env);
  if (problems.length) {
    throw new Error(`Refusing to start: ${problems.join(' ')}`);
  }
}
