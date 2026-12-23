import Link from 'next/link';
import type { AgentSection } from '@repo/core/ai-agents';
import s from './ai-agents.module.css';

const SECTIONS: { key: AgentSection; label: string; icon: string }[] = [
  { key: 'upcoming', label: 'Upcoming', icon: 'calendar_today' },
  { key: 'scheduled', label: 'Scheduled', icon: 'schedule_send' },
  { key: 'reminders', label: 'Reminders', icon: 'notifications' },
  { key: 'routines', label: 'Routines', icon: 'autorenew' },
];

/** The View All pages' bar (mocks upcoming/scheduled/reminders/routines.html): back to the agent, the title, the four pages. */
export function ViewHead({ agentHref, agentName, active, count }: { agentHref: string; agentName: string; active: AgentSection; count: number }) {
  const current = SECTIONS.find((x) => x.key === active)!;
  return (
    <header className={s.viewHead}>
      <div className={s.viewHeadInner}>
        <div className={s.viewHeadLeft}>
          <Link href={agentHref} className={s.backPill}>
            <span className={s.glyph} style={{ fontSize: 16 }} aria-hidden>
              arrow_back
            </span>
            {agentName}
          </Link>
          <h1 className={s.viewTitle}>
            <span className={s.glyph} aria-hidden>
              {current.icon}
            </span>
            {current.label}
            <span className={s.count}>{count}</span>
          </h1>
        </div>
        <nav className={s.pills} aria-label="Intelligence pages">
          {SECTIONS.map((x) => (
            <Link key={x.key} href={`${agentHref}/${x.key}`} className={`${s.pill} ${x.key === active ? s.pillOn : ''}`} aria-current={x.key === active ? 'page' : undefined}>
              {x.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
