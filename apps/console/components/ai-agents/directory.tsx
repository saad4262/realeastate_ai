import Link from 'next/link';
import { TabLink } from '@/components/tab-link';
import { cookies } from 'next/headers';
import { AI_AGENT_FAVS_COOKIE, listAgentCards, parseAgentFavourites, type AgentCard } from '@repo/core/ai-agents';
import { SKILL_GROUPS } from '@repo/core/skill-switches';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';
import { AgentToggle, FavouriteButton } from './card-controls';
import { agentsBase, skillsPath, type AgentsSurface } from './paths';
import s from './ai-agents.module.css';

const slug = (group: string) => group.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

/** The tabs, in the design's order: the hearted ones, everything, then Skills' own groups. */
function tabsOf(agents: readonly AgentCard[]) {
  return [
    { key: 'my', label: 'My Agents' },
    { key: 'all', label: 'All' },
    ...SKILL_GROUPS.filter((g) => agents.some((a) => a.group === g)).map((g) => ({ key: slug(g), label: g })),
  ];
}

/**
 * The AI Agents directory (ADR 0132; mock agents-directory.html): every agent this person may see, as Skills lists them,
 * with the heart (My Agents) and the skill's switch. The tab is the URL. One read of the switches; the hearts are a cookie.
 */
export async function AgentsDirectory({ surface, tab }: { surface: AgentsSurface; tab?: string }) {
  const session = await requireConsoleAccess(surface);
  const [list, jar] = await Promise.all([listAgentCards(getConsoleDb(), session.actor), cookies()]);
  const base = agentsBase(surface);
  if (!list) {
    return (
      <div className={s.page}>
        <h1 className={s.pageTitle}>Agents</h1>
        <p className={s.emptyBox}>You do not have access to AI agents.</p>
      </div>
    );
  }
  // Hearts for agents this person may no longer see are simply not shown.
  const favourites = parseAgentFavourites(jar.get(AI_AGENT_FAVS_COOKIE)?.value).filter((k) => list.agents.some((a) => a.key === k));
  const tabs = tabsOf(list.agents);
  const current = tabs.some((t) => t.key === tab) ? (tab as string) : 'all';
  const shown =
    current === 'my'
      ? favourites.map((k) => list.agents.find((a) => a.key === k)).filter((a): a is AgentCard => Boolean(a))
      : current === 'all'
        ? list.agents
        : list.agents.filter((a) => slug(a.group) === current);
  const onCount = list.agents.filter((a) => a.on).length;

  return (
    <div className={s.page}>
      <h1 className={s.pageTitle}>Agents</h1>
      <nav className={s.tabs} aria-label="Agent groups">
        {tabs.map((t) => (
          <TabLink key={t.key} href={t.key === 'all' ? base : `${base}?tab=${t.key}`} className={`${s.tab} ${current === t.key ? s.tabOn : ''}`} aria-current={current === t.key ? 'page' : undefined}>
            {t.label}
            {t.key === 'my' && favourites.length ? <span className={s.tabCount}>{favourites.length}</span> : null}
            {t.key === 'all' ? <span className={s.tabCount}>{onCount}/{list.agents.length} on</span> : null}
          </TabLink>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className={s.emptyBox}>
          {current === 'my' ? 'No favourites yet. Tap the heart on an agent and it shows here and in the sidebar under My Agents.' : 'No agents here.'}
        </p>
      ) : (
        <div className={s.grid}>
          {shown.map((a) => (
            <article key={a.key} className={`${s.card} ${a.on ? '' : s.cardOff}`}>
              <div className={s.cardTop}>
                <FavouriteButton agentKey={a.key} name={a.name} favourite={favourites.includes(a.key)} />
                <AgentToggle agentKey={a.key} name={a.name} on={a.on} disabled={!list.mayManage} className={s.toggleSlot} />
                <div className={s.art}>
                  <span className={s.artCircle}>
                    <span className={s.glyph} aria-hidden>
                      {a.icon}
                    </span>
                    <span className={s.artBadge}>
                      <span className={s.glyph} aria-hidden>
                        {a.level === 'auto' ? 'bolt' : 'auto_awesome'}
                      </span>
                    </span>
                  </span>
                </div>
              </div>
              <div className={s.cardBody}>
                <Link href={`${base}/${a.slug}`} className={s.cardName}>
                  {a.name}
                </Link>
                <p className={s.cardText}>{a.description}</p>
                <div className={s.tags}>
                  <span className={s.tag}>
                    <span className={s.glyph} aria-hidden>
                      {a.level === 'auto' ? 'bolt' : 'how_to_reg'}
                    </span>
                    {a.level === 'auto' ? 'Runs by itself' : 'Needs approval'}
                  </span>
                  <span className={s.tag}>{a.group}</span>
                  {a.scope === 'agency' ? <span className={s.tag}>Agency only</span> : null}
                  {a.needs ? <span className={s.tag}>Needs {a.needs}</span> : null}
                  {!a.on ? <span className={s.tag}>Off</span> : a.agencyOn === false ? <span className={s.tag}>Agency has it off</span> : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className={s.sideSub}>
        An agent is one of your <Link href={skillsPath(surface)} style={{ textDecoration: 'underline' }}>Skills</Link>: its switch is the skill’s switch.
        {list.holder === 'agency' ? ' Switches here are for the whole agency.' : ' Your switches change only your own work.'}
      </p>
    </div>
  );
}
