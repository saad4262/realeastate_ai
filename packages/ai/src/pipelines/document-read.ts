import type Anthropic from '@anthropic-ai/sdk';
import { createLlm, type ImageMediaType, type Part } from '../llm';
import type { Db } from '@repo/db';
import { DOCUMENT_READ_FEATURE, type DocumentReader } from '@repo/core/documents';
import { getModel, type TokenUsage } from '../models';
import { trackAiRunQuietly } from '../usage';
import { DOCUMENT_READ_INSTRUCTION, DOCUMENT_READ_PROMPT_VERSION, DOCUMENT_READ_SYSTEM } from '../prompts/document-read-v1';

/**
 * The vision reader behind the document tick (ADR 0053 §4): one streamed request per scanned
 * PDF or photo, the file as a base64 `document` / `image` block, metered to `ai_run` (#3) under
 * the document's agency. It returns the words, page by page — never a summary, never a figure
 * the model worked out (#4): what is on the page is what is stored.
 */

const PAGE_MARK = /^=== Page (\d+) ===\s*$/m;

export type DocumentReaderDeps = {
  apiKey: string;
  db: Db;
  /** Test seam: a fake client never reaches the network. */
  client?: Anthropic;
  env?: NodeJS.ProcessEnv;
};

/** "=== Page N ===" sections → one string per page, in order; text before the first mark is page 1. */
export function splitTranscript(text: string): string[] {
  const parts = text.split(/^=== Page \d+ ===\s*$/m);
  if (!PAGE_MARK.test(text)) return [text.trim()];
  const pages = parts.slice(1).map((p) => p.trim());
  const lead = parts[0]?.trim();
  if (lead) pages[0] = pages[0] ? `${lead}\n${pages[0]}` : lead;
  return pages.map((p) => (p === '[no text]' ? '' : p));
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
}

export function createDocumentReader(deps: DocumentReaderDeps): DocumentReader {
  const llm = createLlm(deps);
  const model = getModel('document-read', deps.env);
  return {
    model: model.id,
    async read(input) {
      const data = toBase64(input.bytes);
      const file: Part =
        input.mimeType === 'application/pdf'
          ? { type: 'document', source: { kind: 'base64', mediaType: 'application/pdf', data } }
          : { type: 'image', source: { kind: 'base64', mediaType: input.mimeType as ImageMediaType, data } };
      const startedAt = Date.now();
      let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
      try {
        // Streamed: a 100-page transcript is longer than one response may take to arrive.
        const message = await llm
          .stream({
            model,
            maxTokens: model.maxTokens,
            serverFallback: true,
            ...(model.adaptiveThinking ? { thinking: 'adaptive' as const } : {}),
            ...(model.effort ? { effort: model.effort } : {}),
            system: [{ text: DOCUMENT_READ_SYSTEM, cache: true }],
            messages: [{ role: 'user', content: [file, { type: 'text', text: DOCUMENT_READ_INSTRUCTION }] }],
            providerOptions: { anthropic: { beta: true } },
          })
          .final();
        usage = message.usage;
        if (message.stop === 'refusal') throw new Error('The model declined to read this file');
        // A transcript cut off mid-page would be stored as if it were the whole document.
        if (message.stop === 'max_tokens') throw new Error('The file was too long to read in one pass');
        const text = message.text.trim();
        if (!text) throw new Error('The model returned no text');
        return { pages: splitTranscript(text) };
      } finally {
        // Metered whatever happened: a failed read still cost what it cost.
        await trackAiRunQuietly(deps.db, {
          feature: DOCUMENT_READ_FEATURE,
          model: model.id,
          usage,
          latencyMs: Date.now() - startedAt,
          entityId: input.documentId,
          agencyId: input.agencyId,
          ...(input.userId ? { userId: input.userId } : {}),
          promptVersion: DOCUMENT_READ_PROMPT_VERSION,
        });
      }
    },
  };
}

/** The reader for this server, or null without a key — then scans are marked "reading is not switched on". */
export function documentReaderFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): DocumentReader | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || env.DOCUMENTS_VISION === 'off') return null;
  return createDocumentReader({ apiKey, db, env });
}

export { DOCUMENT_READ_PROMPT_VERSION };
