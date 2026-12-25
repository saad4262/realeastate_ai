import type { Metadata } from 'next';
import Link from 'next/link';
import { consumerSkillBlocks, consumerSkillOffMessage } from '@repo/core/consumer-skills';
import { renovationListing } from '@repo/core/renovation';
import { estimatesFresh } from '@repo/core/renovation/estimates';
import { WebShell } from '../../../components/web-shell';
import { portalFonts } from '../../portal-fonts';
import { getWebDb } from '../../../lib/db';
import { currentWebUser } from '../../../lib/session';
import { RenovationPlanner } from './renovation-planner';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Plan a renovation',
  description: 'Turn what you would change into a plan: what is involved, a price range from Australian cost guides, the trades and permits — and compare your quotes.',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Renovation AI (ADR 0080, C3; mock docs/mocks/consumer-renovation.html, approved by the product team). The page
 * renders the frame; the plan and the rooms come from their endpoints, the quotes stay in this browser. With
 * `?listing=` it starts from a public listing — the server checks it is one. Price ranges only with
 * RENOVATION_ESTIMATES=on and a table younger than its limit (ADR 0080, amended 2026-12-09).
 */
export default async function RenovationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const listingParam = typeof raw.listing === 'string' && UUID.test(raw.listing) ? raw.listing : null;
  const db = getWebDb();
  const user = await currentWebUser();
  const [blocks, found] = await Promise.all([consumerSkillBlocks(db, user ? { userId: user.id } : null), listingParam ? renovationListing(db, listingParam) : Promise.resolve(null)]);
  const block = blocks.get('renovation');
  const estimates = process.env.RENOVATION_ESTIMATES === 'on' && estimatesFresh(new Date());

  return (
    <WebShell bare account={{ signedIn: Boolean(user) }}>
      <main data-skin="portal" data-page="tool" className={`${portalFonts} min-h-screen bg-canvas px-6 pb-16 pt-6 text-[14px]`}>
        <div className="mx-auto w-full max-w-[920px]">
        <h1 className="text-[22px] font-bold tracking-tight text-ink">Plan a renovation</h1>
        <p className="mt-1 max-w-[70ch] text-[13px] text-ink-soft">
          Three steps: tell us what you would change, see the plan{estimates ? ' and a rough budget' : ''}, then compare the quotes builders send you.
        </p>
        {found ? (
          <p className="mt-2 text-sm text-ink">
            For{' '}
            <Link href={`/listing/${found.listingId}`} className="font-semibold underline">
              {found.address}
            </Link>
          </p>
        ) : null}

        {block ? (
          <p role="status" className="mt-6 rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink">
            {consumerSkillOffMessage('renovation', block)}{' '}
            {block === 'switched_off' ? (
              <Link href="/account/skills" className="font-semibold underline">
                Open Agents
              </Link>
            ) : null}
          </p>
        ) : (
          <>
            <RenovationPlanner
              listing={found ? { id: found.listingId, state: found.state, hasPhotos: found.photoUrls.length > 0 } : null}
              quoteScope={found ? `listing:${found.listingId}` : 'general'}
              estimates={estimates}
            />
            <p className="mt-8 border-t border-line pt-3 text-xs leading-relaxed text-ink-soft">
              General information, not building, planning or financial advice. A registered building surveyor, a certifier or the council decides what needs a permit.{' '}
              {estimates
                ? 'Price ranges are estimates from public Australian cost guides, not quotes: only a builder who has seen the home can price the work.'
                : 'We show no prices for renovation work yet.'}
            </p>
          </>
        )}
      </div>
      </main>
    </WebShell>
  );
}
