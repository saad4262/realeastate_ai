// ADR 0117: one pass of the social publishing worker for ONE post — what the minute tick does, for the e2e dry run
// (packages/e2e/tests/social-posting.spec.ts), so it never runs the whole tick (real sends) on DEV. Refuses production.
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { getDb } from '@repo/db';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { runSocialPublishing } from '@repo/core/social';

config({ path: resolve(process.cwd(), '../../.env.local') });
const postId = process.argv[2] ?? '';
const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '';
if (!/^[0-9a-f-]{36}$/.test(postId)) throw new Error('usage: tsx src/social-worker-once.ts <postId>');
if (url.includes('xjklpoyxcvnlhjlxasmv')) throw new Error('Refusing: never against production');
const report = await runSocialPublishing(getDb(url), { keys: tokenKeysFromEnv(), postId });
process.stdout.write(`${JSON.stringify(report)}\n`);
process.exit(0);
