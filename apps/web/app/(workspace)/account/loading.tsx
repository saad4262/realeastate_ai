import { WebShell } from '../../../components/web-shell';
import { Bar } from '../../../components/skeletons';
import { Icon } from '../../../components/icons';
import { ACCOUNT_NAV } from '../../../lib/account-nav';

/**
 * § 10 — this route queries the database, so it declares what it is doing
 * instead of leaving the previous page on screen.
 *
 * ## Why it is the whole page and not a word
 *
 * It used to be the header alone, with the literal string "Loading…" where
 * the email goes and nothing at all below it. That is a THIRD layout — not
 * the previous page, not this one — so arriving here meant a header sliding
 * up as four cards appeared under it, and "Loading…" being replaced by an
 * address mid-sentence. The rest of the site's loaders (`/alerts`,
 * `/search`, `/listing/[id]`, `/chat`) had already settled on the opposite
 * rule: draw the page with its text removed, so the real one fills this in
 * rather than replacing it.
 *
 * So the shape here is page.tsx's: the identity card with its name and email
 * as bars, the saved-searches card, then the tiles drawn for real —
 * they are fixed text from ACCOUNT_NAV, so they arrive here already and do
 * not move when the page lands. `Bar` carries the shimmer and honours
 * `prefers-reduced-motion` on its own — see components/skeleton.module.css.
 *
 * The avatar keeps its real colour rather than becoming a bar: only the
 * initial inside it is unknown.
 *
 * `signedIn: true` is safe to assert here: middleware has already redirected
 * anyone without a session away from /account, so a skeleton for this route
 * is only ever rendered for somebody who has one.
 */
export default function AccountLoading() {
  return (
    <WebShell bare account={{ signedIn: true }}>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8" aria-busy="true" aria-label="Loading your account">
        <header className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-card p-6" aria-hidden>
          <span className="size-16 flex-none rounded-full bg-brand" />
          <div className="min-w-0 flex-1">
            <Bar w="11rem" h="1.75rem" />
            <div className="mt-2">
              <Bar w="14rem" h="0.875rem" />
            </div>
          </div>
        </header>
        <section className="mt-4 rounded-2xl bg-brand-soft p-5" aria-hidden>
          <Bar w="8rem" h="1rem" />
          <div className="mt-2">
            <Bar w="60%" h="0.875rem" />
          </div>
        </section>
        <div className="mt-8 gap-6 md:columns-2" aria-hidden>
          {ACCOUNT_NAV.map((g) => (
            <section key={g.title} className="mb-6 break-inside-avoid">
              <h2 className="mb-3 mt-0 text-xs font-bold uppercase tracking-wider text-ink-soft">{g.title}</h2>
              <ul className="m-0 list-none divide-y divide-line-subtle overflow-hidden rounded-2xl border border-line bg-card p-0">
                {g.items.map((i) => (
                  <li key={i.href} className="flex items-center gap-3 px-4 py-3.5">
                    <span className="grid size-10 flex-none place-items-center rounded-xl bg-brand-soft text-brand">
                      <Icon name={i.icon} className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink">{i.label}</span>
                      <span className="block text-sm text-ink-soft">{i.blurb}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </WebShell>
  );
}
