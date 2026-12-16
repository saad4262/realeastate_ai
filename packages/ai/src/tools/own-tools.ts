import { z } from 'zod';
import { signWatchProposal } from '@repo/core/watch';
import type { OwnRecordsAsk } from '@repo/core/own-records';
import type { ToolContext, ToolOutcome } from './context';

/** The visitor's own things in a chat (ADR 0122): what they watch, keep notes on and are known to like, and a card to watch an address. */

const LABEL: Record<OwnRecordsAsk, string> = { watching: 'Looking at the addresses you watch…', inspection_notes: 'Looking at your inspection notes…', profile: 'Looking at your profile…' };

export async function runOwnRecords(ask: OwnRecordsAsk, ctx: ToolContext): Promise<ToolOutcome> {
  const label = LABEL[ask];
  const found = await ctx.own(ask);
  if (!found) return { label, isError: true, result: { needsSignIn: true, error: 'This is kept for signed-in people only. Say it needs a free account.' } };
  return { label, result: { records: found.lines, note: found.note, instruction: 'Answer from these records only, copying each date and figure exactly. The page opens from the button under your answer: never write a link.' }, pageLink: found.page };
}

export const watchAddressInput = z.object({ listingId: z.string().uuid().optional(), propertyId: z.string().uuid().optional() }).strip();

export async function runWatchAddress(input: z.infer<typeof watchAddressInput>, ctx: ToolContext): Promise<ToolOutcome> {
  const label = 'Getting that address ready to watch…';
  const ref = input.listingId ? { listingId: input.listingId } : input.propertyId ? { propertyId: input.propertyId } : null;
  if (!ref) return { label, isError: true, result: { error: 'Which address? Find it first with search_listings or explain_home and pass its id. Ask the visitor if it is not clear.' } };
  if (!ctx.proposalSecret) return { label, isError: true, result: { error: 'Addresses cannot be watched from here just now.' } };
  const address = await ctx.addressOf(ref);
  if (!address) return { label, isError: true, result: { error: 'That address has never been advertised on this site, so it cannot be watched.', instruction: 'Say so in one sentence.' } };
  return {
    label,
    result: { proposed: true, address, instruction: 'The card is on screen. Say that watching starts only when they press Accept, and never that it has started.' },
    actingDraft: { kind: 'watch', token: signWatchProposal(ref, ctx.proposalSecret), title: `Watch ${address}`, lines: ['You are told when it is listed, changes price, goes under offer or sells.'] },
  };
}
