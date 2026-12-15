import type { Metadata } from 'next';
import Link from 'next/link';
import { CONSUMER_SKILL_GROUPS, listConsumerSkillFavourites, listConsumerSkills, type ConsumerSkillView } from '@repo/core/consumer-skills';
import { agentIcon } from '../../../../components/agent-icons';
import { AppFrame } from '../../../../components/app-frame';
import { Icon } from '../../../../components/icons';
import { PageHead } from '../../../../components/page-head';
import { ensureConsumerAccount } from '../../../../lib/account';
import { getWebDb } from '../../../../lib/db';
import { requireWebUser } from '../../../../lib/session';
import { FavouriteButton } from './favourite-button';
import { SkillSwitch } from './skill-switch';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Agents',
  robots: { index: false, follow: false },
};

const slug = (group: string) => group.toLowerCase().replace(/[^a-z]+/g, '-');

type Params = { tab?: string; active?: string; q?: string };

/** This page's URL with one thing changed, so a tab keeps the filters and a filter keeps the tab. */
function href(params: Params, change: Params): string {
  const next = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...change })) if (v && !(k === 'tab' && v === 'mine')) next.set(k, v);
  const query = next.toString();
  return query ? `/account/skills?${query}` : '/account/skills';
}

/**
 * The buyer's agents — their AI skills (ADR 0080) — as cards, by tab (2026-12-14): the ones switched on, all of
 * them, one group, or the hearted ones; narrowed by "Active only" and a name search. Two reads, together: the
 * buyer's switches and their hearts. The list itself is the catalog in code.
 */
export default async function AgentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireWebUser('/account/skills');
  const session = await ensureConsumerAccount();
  if (!session) return null;

  const db = getWebDb();
  const actor = { userId: session.id };
  const [skills, favourites, params] = await Promise.all([listConsumerSkills(db, actor), listConsumerSkillFavourites(db, actor), searchParams]);
  const tab = params.tab ?? 'mine';
  const activeOnly = params.active === '1';
  const q = params.q?.trim().toLowerCase().slice(0, 60) ?? '';
  const group = CONSUMER_SKILL_GROUPS.find((g) => slug(g) === tab);

  const shown = skills
    .filter((s) =>
      tab === 'mine' ? s.status !== 'planned' && s.chosen : tab === 'favourites' ? favourites.has(s.key) : group ? s.group === group : true,
    )
    .filter((s) => !activeOnly || s.on)
    .filter((s) => !q || `${s.name} ${s.description}`.toLowerCase().includes(q));

  const tabs = [
    { key: 'mine', label: 'My agents' },
    { key: 'all', label: 'All' },
    ...CONSUMER_SKILL_GROUPS.map((g) => ({ key: slug(g), label: g })),
    { key: 'favourites', label: `Favourites${favourites.size ? ` (${favourites.size})` : ''}` },
  ].map((t) => ({ href: href(params, { tab: t.key }), label: t.label, active: t.key === tab }));

  return (
    <AppFrame wide>
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-2 sm:px-8 lg:pt-8">
        <PageHead title="Agents" tabs={tabs} />

        <div className="-mt-2 mb-5 flex flex-wrap items-center gap-2">
          <form action="/account/skills" className="relative w-full flex-none sm:w-72">
            {tab !== 'mine' ? <input type="hidden" name="tab" value={tab} /> : null}
            {activeOnly ? <input type="hidden" name="active" value="1" /> : null}
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
            <input
              type="search"
              name="q"
              defaultValue={params.q ?? ''}
              placeholder="Search agents"
              aria-label="Search agents"
              className="box-border block h-9 w-full rounded-lg border border-line bg-card pl-9 pr-3 font-[inherit] text-sm text-ink outline-none focus:border-brand"
            />
          </form>
          <Link
            href={href(params, { active: activeOnly ? '' : '1' })}
            aria-current={activeOnly ? 'true' : undefined}
            className={`box-border inline-flex h-9 flex-none items-center gap-2 rounded-lg border px-3 text-sm no-underline transition-colors ${
              activeOnly ? 'border-brand bg-brand-soft font-medium text-brand-deep' : 'border-line bg-card text-ink-soft hover:text-ink'
            }`}
          >
            <span className={`size-2 rounded-full ${activeOnly ? 'bg-brand' : 'bg-line-strong'}`} aria-hidden />
            Active only
          </Link>
          <span className="ml-auto text-xs text-ink-soft">
            {shown.length} {shown.length === 1 ? 'agent' : 'agents'}
          </span>
        </div>

        {shown.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-ink-soft">
            {q || activeOnly
              ? 'No agent matches. Clear the search or turn off "Active only".'
              : tab === 'favourites'
                ? 'No favourites yet. Press the heart on an agent to keep it here.'
                : 'No agents switched on yet. Open All and turn one on.'}
          </p>
        ) : (
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((s) => (
              <AgentCard key={s.key} skill={s} favourite={favourites.has(s.key)} />
            ))}
          </ul>
        )}
      </main>
    </AppFrame>
  );
}

function AgentCard({ skill, favourite }: { skill: ConsumerSkillView; favourite: boolean }) {
  const planned = skill.status === 'planned';
  const tags = [
    skill.group,
    skill.kind === 'acts' ? 'Acts for you' : 'Answers',
    ...(skill.status === 'partial' ? ['More coming'] : []),
    ...(skill.block === 'paused' ? ['Paused for everyone'] : []),
  ];
  return (
    <li className="group flex flex-col overflow-hidden rounded-xl border border-line bg-card transition-shadow hover:shadow-card">
      <div className="relative grid h-24 place-items-center bg-[#f5f5f5]">
        <div className="absolute left-2.5 top-2.5">
          <FavouriteButton skillKey={skill.key} name={skill.name} favourite={favourite} />
        </div>
        <div className="absolute right-2.5 top-2.5">
          {planned ? (
            <span className="rounded-full bg-card px-2 py-0.5 text-[0.6875rem] font-medium text-ink-soft">Coming soon</span>
          ) : (
            // The buyer's own choice, still theirs to change while the platform has it paused; a tag says why it is not running.
            <SkillSwitch skillKey={skill.key} name={skill.name} on={skill.chosen} />
          )}
        </div>
        <span className={`grid size-11 place-items-center rounded-xl bg-card shadow-sm ${skill.on ? 'text-brand' : 'text-ink-soft'}`}>
          <Icon name={agentIcon(skill.key)} className="size-[22px]" />
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-2">
          <h2 className="m-0 truncate text-[0.9375rem] font-semibold leading-snug text-ink">{skill.name}</h2>
          {skill.on ? <span className="size-1.5 flex-none rounded-full bg-[#16a34a]" role="img" title="Active" aria-label="Active" /> : null}
        </div>
        <p className="m-0 mt-1 line-clamp-2 text-[0.8125rem] leading-relaxed text-ink-soft">{skill.description}</p>
        <div className="mt-auto flex flex-wrap gap-1 pt-3">
          {tags.map((t) => (
            <span key={t} className="rounded bg-sunken px-1.5 py-0.5 text-[0.6875rem] text-ink-soft">
              {t}
            </span>
          ))}
        </div>
        {planned ? null : skill.on ? (
          <Link
            href={`/chat?agent=${skill.key}`}
            className="mt-3 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-brand text-[0.8125rem] font-medium text-white no-underline transition-colors hover:bg-brand-deep"
          >
            Chat now
          </Link>
        ) : (
          <p className="m-0 mt-3 flex h-8 items-center justify-center rounded-lg bg-sunken text-[0.8125rem] text-ink-soft">
            {skill.block === 'paused' ? 'Paused for now' : 'Switch it on to chat'}
          </p>
        )}
      </div>
    </li>
  );
}
