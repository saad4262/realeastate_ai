import type { Metadata } from 'next';
import Link from 'next/link';
import { consumerSkillBlocks, consumerSkillOffMessage } from '@repo/core/consumer-skills';
import { ACTION_TEXT, ALLOWED, automationLog, DELIVERY_TEXT, listAutomations, MAX_AUTOMATIONS, SCOPE_TEXT, TRIGGER_TEXT, TRIGGERS } from '@repo/core/automation';
import { listRunsForUser, listSchedules } from '@repo/core/schedules';
import { AU_TIMEZONES, timezoneLabel } from '@repo/core/schedules';
import { AppFrame } from '../../../../components/app-frame';
import { PageHead } from '../../../../components/page-head';
import { AlertSections, EmptyCard, SectionHead } from '../../../alerts/alert-sections';
import { Icon } from '../../../../components/icons';
import { ensureConsumerAccount } from '../../../../lib/account';
import { getWebDb } from '../../../../lib/db';
import { requireWebUser } from '../../../../lib/session';
import { createAutomationAction, deleteAutomationAction, pauseAutomationAction, resumeAutomationAction, undoAutomationAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Automations', robots: { index: false, follow: false } };

const when = (d: Date) => d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' });

/**
 * Automation (ADR 0080, C8 decisions 8–11; mock docs/mocks/consumer-acting.html#automations): when something happens to
 * a home the buyer follows, tell them or tidy their own shortlist — never anything to an agent. Every action is on the
 * log with Undo. Off until switched on; reading, pausing, deleting and Undo always work.
 */
export default async function AutomationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireWebUser('/account/automations');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const db = getWebDb();
  const actor = { userId: session.id };
  // ADR 0110: My alerts lives here too, so its runs are the one extra read; the schedules were already read for the form.
  const [automations, log, blocks, searches, runs] = await Promise.all([listAutomations(db, actor), automationLog(db, actor), consumerSkillBlocks(db, actor), listSchedules(db, actor), listRunsForUser(db, actor, { limit: 20 })]);
  const block = blocks.get('automation');
  const error = typeof (await searchParams).error === 'string' ? ((await searchParams).error as string).slice(0, 200) : null;

  const running = searches.filter((x) => x.status === 'active').length;
  const on = automations.filter((x) => x.status === 'active').length;
  const pill = 'rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink';
  const field = 'mt-1 w-full rounded-xl border border-line bg-card px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none';
  const status = (active: boolean) =>
    active
      ? 'shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success'
      : 'shrink-0 rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold text-ink-soft';

  return (
    <AppFrame>
      <main className="mx-auto w-full max-w-3xl pb-16 pt-8">
        <PageHead
          title="Scheduled tasks"
          tabs={[
            { href: '/account/tasks', label: 'Tasks', active: false },
            { href: '/account/automations', label: 'Automations', active: true },
          ]}
        />
        <p className="m-0 mt-1 text-ink-soft">
          Emails of new listings from your saved searches, and what to do when a home you follow changes. Nothing here
          ever writes to an agent.
        </p>

        {/* Counts from the rows this page already read: no query of their own. */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {[
            { icon: 'bell' as const, n: searches.length, label: `saved ${searches.length === 1 ? 'search' : 'searches'}`, sub: `${running} on` },
            { icon: 'bolt' as const, n: automations.length, label: automations.length === 1 ? 'automation' : 'automations', sub: block ? 'Switched off in Agents' : `${on} on, up to ${MAX_AUTOMATIONS}` },
          ].map((x) => (
            <div key={x.icon} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4">
              <span className="grid size-10 flex-none place-items-center rounded-xl bg-brand-soft text-brand">
                <Icon name={x.icon} className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="m-0 text-ink">
                  <span className="font-display text-2xl font-semibold tabular-nums">{x.n}</span> {x.label}
                </p>
                <p className="m-0 text-xs text-ink-soft">{x.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {error ? <p className="mb-0 mt-4 rounded-xl bg-alert-soft px-4 py-3 text-sm text-alert">{error}</p> : null}

        <AlertSections schedules={searches} runs={runs} alertsBlock={blocks.get('smart_alerts')} />

        <section className="mt-12">
          <SectionHead icon="bolt" title="When a home you follow changes" sub="Tell you, or tidy your own shortlist. Every action can be undone." />

          {block ? (
            <p role="status" className="mb-0 mt-4 rounded-xl bg-notice-soft px-4 py-3 text-sm text-ink">
              {consumerSkillOffMessage('automation', block)}{' '}
              {block === 'switched_off' ? (
                <Link href="/account/skills" className="font-semibold text-brand underline">
                  Open Agents
                </Link>
              ) : null}
            </p>
          ) : null}

          {automations.length === 0 ? (
            <EmptyCard title="No automations yet">
              Set one up below, or ask the guide: &ldquo;if anything on my shortlist drops its price, tell me&rdquo;.
            </EmptyCard>
          ) : (
            <ul className="m-0 mt-4 list-none divide-y divide-line-subtle rounded-2xl border border-line bg-card p-0">
              {automations.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <div className="min-w-[12rem] flex-1">
                    <p className="m-0 font-semibold text-ink">{a.when}</p>
                    <p className="m-0 text-sm text-ink-soft">→ {a.then}</p>
                  </div>
                  <span className={status(a.status === 'active')}>{a.status === 'active' ? 'On' : 'Paused'}</span>
                  <form action={a.status === 'active' ? pauseAutomationAction : resumeAutomationAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className={pill}>{a.status === 'active' ? 'Pause' : 'Resume'}</button>
                  </form>
                  <form action={deleteAutomationAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className={`${pill} hover:border-alert hover:text-alert`}>Delete</button>
                  </form>
                </li>
              ))}
            </ul>
          )}

          <h3 className="mb-0 mt-6 text-xs font-bold uppercase tracking-wider text-ink-soft">What your automations did</h3>
          {log.length === 0 ? (
            <p className="mb-0 mt-2 rounded-2xl border border-line bg-card px-5 py-4 text-sm text-ink-soft">Nothing yet.</p>
          ) : (
            <ul className="m-0 mt-2 list-none divide-y divide-line-subtle rounded-2xl border border-line bg-card p-0 text-sm">
              {log.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-[12rem] flex-1">
                    <p className="m-0 text-ink">
                      <b className="font-semibold">
                        {e.actionTaken === 'added' ? `Added ${e.address} to your shortlist` : e.actionTaken === 'removed' ? `Took ${e.address} off your shortlist` : `Told you: ${e.address}`}
                      </b>{' '}
                      · {e.text}
                    </p>
                    <p className="m-0 text-xs text-ink-faint">{e.automationWhen}</p>
                  </div>
                  <span className="text-xs text-ink-soft">
                    {when(e.createdAt)}
                    {e.emailedAt ? ' · emailed' : ''}
                    {e.undoneAt ? ' · undone' : ''}
                  </span>
                  {e.actionTaken && !e.undoneAt ? (
                    <form action={undoAutomationAction}>
                      <input type="hidden" name="id" value={e.id} />
                      <button className={pill}>Undo</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <p className="mb-0 mt-2 text-xs text-ink-faint">Undo puts your shortlist back as it was and leaves the automation on.</p>

          {!block ? (
            <form action={createAutomationAction} className="mt-6 rounded-2xl border border-line bg-card p-5">
              <h3 className="m-0 text-base font-semibold text-ink">New automation</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm text-ink-soft">
                  When
                  <select name="trigger" defaultValue="price_reduced" className={field}>
                    {TRIGGERS.map((t) => (
                      <option key={t} value={t}>
                        {t === 'new_match' ? 'a new home matches a saved search' : `a home ${TRIGGER_TEXT[t]}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm text-ink-soft">
                  About
                  <select name="scope" defaultValue="shortlist" className={field}>
                    {(['shortlist', 'watched', 'both'] as const).map((x) => (
                      <option key={x} value={x}>
                        {SCOPE_TEXT[x]}
                      </option>
                    ))}
                  </select>
                </label>
                {searches.length ? (
                  <label className="block text-sm text-ink-soft sm:col-span-2">
                    Saved search (for a new match)
                    <select name="searchId" defaultValue={searches[0]!.id} className={field}>
                      {searches.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="block text-sm text-ink-soft sm:col-span-2">
                  Then
                  <select name="action" defaultValue="tell" className={field}>
                    {(['tell', 'shortlist_add', 'shortlist_remove'] as const).map((x) => (
                      <option key={x} value={x}>
                        {ACTION_TEXT[x]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm text-ink-soft">
                  Email
                  <select name="delivery" defaultValue="daily" className={field}>
                    <option value="daily">{DELIVERY_TEXT.daily}</option>
                    <option value="instant">{DELIVERY_TEXT.instant}</option>
                  </select>
                </label>
                <label className="block text-sm text-ink-soft">
                  Time zone
                  <select name="timeZone" defaultValue="Australia/Sydney" className={field}>
                    {AU_TIMEZONES.map((z) => (
                      <option key={z} value={z}>
                        {timezoneLabel(z)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button type="submit" className="mt-5 rounded-full bg-brand px-5 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-deep">
                Save automation
              </button>
              <p className="mb-0 mt-3 text-xs leading-relaxed text-ink-faint">
                What fits: {Object.entries(ALLOWED).filter(([, v]) => v.actions.length > 1).map(([t, v]) => `${t === 'new_match' ? 'a new match' : `“${TRIGGER_TEXT[t as keyof typeof TRIGGER_TEXT]}”`} can ${v.actions.filter((x) => x !== 'tell').map((x) => ACTION_TEXT[x].split(',')[0]!.toLowerCase()).join(' or ')}`).join('; ')}. Enquire, book or make an offer are not here on purpose — those go through Agent AI&rsquo;s draft, which you send yourself.
              </p>
            </form>
          ) : null}
        </section>
      </main>
    </AppFrame>
  );
}
