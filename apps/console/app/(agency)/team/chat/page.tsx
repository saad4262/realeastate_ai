import Link from 'next/link';
import { redirect } from 'next/navigation';
import { listListingLabels } from '@repo/core/team-workspace';
import {
  getTeamThread,
  listColleagues,
  listTeamThreads,
  TeamMessageError,
  type TeamThreadView,
} from '@repo/core/team-messages';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { NewTeamMessage, TeamMarkRead, TeamReply } from '@/components/team-messages/islands';
import { getConsoleDb } from '../../../../lib/db';
import { loadActor } from '../../../../lib/load-actor';
import { requireConsoleAccess } from '../../../../lib/require-console-access';
import { getTeamRoster } from '../../../../lib/team-roster';
import { initialsOf } from '../member-table';
import { TaskForm } from '../_workspace/small-forms';

const TIME = new Intl.DateTimeFormat('en-AU', {
  hour: 'numeric',
  minute: '2-digit',
  day: 'numeric',
  month: 'short',
  timeZone: 'Australia/Sydney',
});
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || '';

/**
 * ADR 0144: Team Chat & Online Agents, the Stitch tab, on the existing team messages (ADR 0035): a conversation is
 * a "channel", only the people on it read it, and replies by email land back here. "Create task from chat" gives
 * someone a member_task tied to the conversation.
 */
export default async function TeamChatPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const withUser = one(params.with);
  if (withUser) redirect(`/team/chat?new=1&to=${encodeURIComponent(withUser)}`);
  const session = await requireConsoleAccess('agency');
  const actor = (await loadActor(session.actor.userId)) ?? session.actor;
  const db = getConsoleDb();
  const starting = one(params.new) === '1';
  const [list, { roster }, labels] = await Promise.all([
    listTeamThreads(db, actor),
    getTeamRoster(),
    listListingLabels(db, session.actor),
  ]);
  const threadId = one(params.thread) || (!starting ? (list.rows[0]?.id ?? '') : '');
  let view: TeamThreadView | null = null;
  let problem: string | null = null;
  if (threadId && !starting) {
    try {
      view = await getTeamThread(db, actor, threadId);
    } catch (err) {
      problem = err instanceof TeamMessageError ? err.message : 'Could not open that conversation';
    }
  }
  const colleagues = starting ? await listColleagues(db, actor) : [];
  const online = roster.filter((r) => r.online && r.userId !== actor.userId);
  const people = roster
    .filter((r) => r.status === 'active')
    .map((r) => ({ userId: r.userId, name: r.name }));

  return (
    <div className={`${f.root} ${w.page}`}>
      <header className={w.head}>
        <div>
          <h1 className={w.h1}>Team Chat &amp; Online Agents</h1>
          <p className={w.sub}>
            Coordinate tasks, open homes and handovers. Only the people on a conversation can read
            it; replies by email land here.
          </p>
        </div>
        <div className={w.actions}>
          <span className={f.pillOk}>
            <span className={w.dot} aria-hidden /> {online.length + 1} Online
          </span>
          {list.maySend ? (
            <Link href="/team/chat?new=1" className={f.btnPrimary}>
              <span className={f.glyph} aria-hidden>
                edit_square
              </span>
              New message
            </Link>
          ) : null}
        </div>
      </header>

      <div
        className={w.cols}
        style={{ gridTemplateColumns: 'minmax(240px, 1fr) minmax(0, 2.4fr)' }}
      >
        <aside className={w.stack}>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2
                className={w.cardTitle}
                style={{
                  fontSize: 13,
                  fontFamily: 'var(--f-body)',
                  fontWeight: 600,
                  letterSpacing: 0.4,
                }}
              >
                CHANNELS
              </h2>
            </div>
            <div className={w.cardBody}>
              {list.rows.length ? (
                <div className={w.list}>
                  {list.rows.map((r) => (
                    <Link
                      key={r.id}
                      href={`/team/chat?thread=${r.id}`}
                      className={w.listRow}
                      style={{
                        textDecoration: 'none',
                        background: r.id === view?.id ? 'var(--blue-bg)' : undefined,
                      }}
                    >
                      <span style={{ minWidth: 0 }}>
                        <strong
                          style={{
                            fontWeight: r.unread ? 600 : 500,
                            color: r.id === view?.id ? 'var(--blue)' : undefined,
                          }}
                        >
                          # {r.subject}
                        </strong>
                        <span className={w.muted} style={{ display: 'block' }}>
                          {r.others.join(', ') || 'Just you'}
                        </span>
                      </span>
                      {r.unread ? <span className={f.pillBlue}>New</span> : null}
                    </Link>
                  ))}
                </div>
              ) : (
                <p className={w.insightText}>No conversations yet. Start one with New message.</p>
              )}
            </div>
          </section>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2
                className={w.cardTitle}
                style={{
                  fontSize: 13,
                  fontFamily: 'var(--f-body)',
                  fontWeight: 600,
                  letterSpacing: 0.4,
                }}
              >
                ONLINE COLLEAGUES ({online.length})
              </h2>
            </div>
            <div className={w.cardBody}>
              {online.length ? (
                <div className={w.list}>
                  {online.map((r) => (
                    <Link
                      key={r.userId}
                      href={`/team/chat?new=1&to=${r.userId}`}
                      className={w.listRow}
                      style={{ textDecoration: 'none' }}
                    >
                      <span>
                        <span
                          className={w.dot}
                          style={{ display: 'inline-block', marginRight: 8 }}
                          aria-hidden
                        />
                        {r.name} ·{' '}
                        {r.positionTitle ?? (r.memberKind === 'staff' ? 'Staff' : 'Agent')}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className={w.insightText}>Nobody else is in the console right now.</p>
              )}
            </div>
          </section>
        </aside>

        <section className={w.card}>
          {starting ? (
            <div className={w.cardBody} style={{ paddingTop: 16 }}>
              <NewTeamMessage
                colleagues={colleagues}
                basePath="/team/chat"
                preselected={one(params.to) ? [one(params.to)] : []}
              />
            </div>
          ) : problem ? (
            <p className={f.alert} role="alert" style={{ margin: 16 }}>
              {problem}
            </p>
          ) : view ? (
            <>
              <div className={`${w.cardHead} ${w.cardHeadRule}`}>
                <div>
                  <h2 className={w.cardTitle}># {view.subject}</h2>
                  <p className={w.cardSub}>
                    {view.people.map((p) => (p.you ? 'You' : p.name)).join(', ')}
                  </p>
                </div>
                <TaskForm
                  listings={labels}
                  people={people}
                  threadId={view.id}
                  label="+ Create Task from Chat"
                />
              </div>
              <TeamMarkRead
                threadId={view.id}
                unread={list.rows.find((r) => r.id === view?.id)?.unread ?? false}
              />
              <ul className={w.timeline}>
                {view.messages.map((m) => (
                  <li key={m.id} style={{ gridTemplateColumns: '32px minmax(0, 1fr) auto' }}>
                    <span className={w.avatar} aria-hidden>
                      {initialsOf(m.senderName)}
                    </span>
                    <span>
                      <strong className={w.name}>{m.mine ? 'You' : m.senderName}</strong>
                      <span
                        className={w.fieldValue}
                        style={{ display: 'block', whiteSpace: 'pre-wrap' }}
                      >
                        {m.text}
                      </span>
                      {m.channel === 'email' ? (
                        <span className={w.muted}>Replied by email</span>
                      ) : null}
                    </span>
                    <span className={`${w.muted} ${w.nowrap}`}>{TIME.format(m.createdAt)}</span>
                  </li>
                ))}
              </ul>
              {view.maySend ? (
                <div className={w.cardBody}>
                  <TeamReply
                    threadId={view.id}
                    to={view.people
                      .filter((p) => !p.you)
                      .map((p) => p.name)
                      .join(', ')}
                  />
                </div>
              ) : null}
            </>
          ) : (
            <p className={w.empty}>Pick a conversation, or start one with New message.</p>
          )}
        </section>
      </div>
    </div>
  );
}
