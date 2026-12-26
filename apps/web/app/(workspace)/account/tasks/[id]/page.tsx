import type { Metadata } from 'next';
import { SubmitButton } from '@repo/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listThreads } from '@repo/core/chat';
import { consumerSkill } from '@repo/core/consumer-skills';
import { getTask, stepsByAgent, stepText, TASK_SECTION_TEXT, type ReportSection, type TaskRun } from '@repo/core/tasks';
import { agentIcon } from '../../../../../components/agent-icons';
import { AppFrame } from '../../../../../components/app-frame';
import { Glyph, Icon } from '../../../../../components/icons';
import styles from '../../../../../components/sidebar.module.css';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import { pauseTaskAction, resumeTaskAction, skipEmptyAction } from '../actions';
import { DeleteTask, TaskView } from './task-view';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Scheduled task', robots: { index: false, follow: false } };

const STATUS: Record<string, string> = { active: 'On', paused: 'Paused', failing: 'Stopped after errors', done: 'Done, it ran once' };
const button = 'h-8 rounded-lg border border-line bg-card px-3 font-[inherit] text-[0.8125rem] font-medium text-ink hover:border-ink';

/** How a run ended, in the buyer's words. */
function outcome(r: TaskRun): string {
  if (r.status === 'failed') return 'Could not finish';
  if (r.status === 'running') return 'Running now';
  if (r.emailStatus === 'sent') return 'Emailed';
  return r.emailStatus === 'failed' ? 'The email did not send' : 'Not emailed, nothing new';
}

/**
 * One scheduled task (ADR 0080, C8; ADR 0121): a report in the middle — the newest, or the one its Library opened — and
 * the same right-hand panel an agent's chat has: what each run did, past reports and chats about them, and its details.
 * The owner's only. The task, its runs, and its chats: three reads.
 */
export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ run?: string; error?: string }> }) {
  const [{ id }, { run: wanted, error }] = await Promise.all([params, searchParams]);
  await requireWebUser(`/account/tasks/${id}`);
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const db = getWebDb();
  const actor = { userId: session.id };
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [found, chats] = await Promise.all([getTask(db, actor, id, { runs: 20 }), listThreads(db, actor, { scheduleId: id })]);
  if (!found) notFound();
  const { task, runs } = found;
  const reports = runs.filter((r) => r.report);
  const shown = runs.find((r) => r.id === wanted) ?? runs[0];
  const when = (d: Date) => d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: task.timezone });

  const activity = runs.length ? (
    <ul className={styles.infoCard}>
      {runs.map((r) => (
        <li key={r.id} className="border-t border-line-subtle py-2 first:border-t-0">
          <p className="m-0 font-medium text-ink">{when(r.scheduledFor)}</p>
          <p className={styles.infoNote}>{outcome(r)}</p>
          {r.report?.sections.map((s) => (
            <p key={s.key} className={styles.infoNote}>
              {consumerSkill(TASK_SECTION_TEXT[s.key].agent).name}: {s.skipped ? 'skipped, it was off' : s.rows.length ? `${s.rows.length} ${s.rows.length === 1 ? 'result' : 'results'}` : 'nothing this time'}
            </p>
          ))}
        </li>
      ))}
    </ul>
  ) : (
    <p className={styles.infoNote}>It has not run yet. {task.status === 'active' ? `The first run is ${when(task.nextRunAt)}.` : 'Resume it and it will run at its next time.'}</p>
  );

  const library = (
    <>
      <section className={styles.infoGroup}>
        <h3 className={styles.infoGroupTitle}>Reports</h3>
        {reports.length ? (
          <ul className={styles.infoCard}>
            {reports.map((r) => (
              <li key={r.id}>
                <Link href={`/account/tasks/${task.id}?run=${r.id}`} aria-current={r.id === shown?.id ? 'page' : undefined}>
                  <Icon name="doc" className="size-[17px]" />
                  <span>{when(r.scheduledFor)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.infoNote}>Each report is kept here.</p>
        )}
      </section>
      {chats.length ? (
        <section className={styles.infoGroup}>
          <h3 className={styles.infoGroupTitle}>Chats about it</h3>
          <ul className={styles.infoCard}>
            {chats.map((c) => (
              <li key={c.id}>
                <Link href={`/chat?thread=${c.id}`} title={c.title}>
                  <Glyph name="chat_bubble" className="size-[17px]" />
                  <span>{c.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );

  const details = (
    <div className={styles.infoCard}>
      {task.prompt ? (
        <>
          <p className={styles.infoLabel}>You asked for</p>
          <p className="m-0 mb-3">&ldquo;{task.prompt}&rdquo;</p>
        </>
      ) : null}
      <p className={styles.infoLabel}>What it does</p>
      <ul className="m-0 mb-3 grid list-none gap-2 p-0">
        {stepsByAgent(task.sections).map(({ agent, steps }) => (
          <li key={agent} className="flex gap-2">
            <Icon name={agentIcon(agent)} className="mt-0.5 size-4" />
            <span>
              <b className="font-medium">{consumerSkill(agent).name}</b>
              <br />
              {steps.map(stepText).join(', ')}
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.infoLabel}>Where</p>
      <p className="m-0 mb-3 first-letter:uppercase">{task.area}</p>
      <p className={styles.infoLabel}>When</p>
      <p className="m-0 mb-3">
        {task.when}
        {task.status === 'active' ? <span className={styles.infoNote}> · next {when(task.nextRunAt)}</span> : null}
      </p>
      <form action={skipEmptyAction} className="mb-3 flex items-center justify-between gap-2">
        <input type="hidden" name="id" value={task.id} />
        <label className="flex items-center gap-2">
          <input type="checkbox" name="skipEmpty" defaultChecked={task.skipEmpty} className="accent-brand" /> Skip the email when nothing is new
        </label>
        <SubmitButton className={button} pending="Saving…">Save</SubmitButton>
      </form>
      <div className="flex gap-2">
        {task.status === 'done' ? null : (
          <form action={task.status === 'active' ? pauseTaskAction : resumeTaskAction}>
            <input type="hidden" name="id" value={task.id} />
            <SubmitButton className={button} pending={task.status === 'active' ? 'Pausing…' : 'Resuming…'}>{task.status === 'active' ? 'Pause' : 'Resume'}</SubmitButton>
          </form>
        )}
        <DeleteTask id={task.id} name={task.name} />
      </div>
    </div>
  );

  return (
    <AppFrame wide>
      <TaskView
        name={task.name}
        tabs={[
          { id: 'activity', label: 'Activity', content: activity },
          { id: 'library', label: 'Library', content: library },
          { id: 'details', label: 'Details', content: details },
        ]}
      >
        <Link href="/chat?agent=tasks" className="text-[0.8125rem] text-ink-soft no-underline hover:text-ink">
          ← Scheduled tasks
        </Link>
        <h1 className="m-0 mt-2 font-[family-name:var(--font-heading,var(--font-display))] text-[1.375rem] font-[number:var(--heading-weight,500)] tracking-tight text-ink">{task.name}</h1>
        <p className="m-0 mt-1 text-sm text-ink-soft">
          {STATUS[task.status]} · {task.when}
        </p>
        {typeof error === 'string' && error ? (
          <p role="alert" className="mb-0 mt-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            {error.slice(0, 200)}
          </p>
        ) : null}
        {shown ? (
          <Report run={shown} title={when(shown.scheduledFor)} askHref={shown.report && shown.id === reports[0]?.id ? `/chat?task=${task.id}` : null} />
        ) : (
          <p className="mt-6 rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-ink-soft">
            No report yet. {task.status === 'active' ? `The first runs ${when(task.nextRunAt)}.` : 'Resume the task to get one.'}
          </p>
        )}
      </TaskView>
    </AppFrame>
  );
}

function Report({ run, title, askHref }: { run: TaskRun; title: string; askHref: string | null }) {
  return (
    <article className="mt-6 rounded-2xl border border-line bg-card p-5">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[0.9375rem] font-semibold text-ink">{title}</h2>
          <p className="m-0 text-xs text-ink-soft">{outcome(run)}</p>
        </div>
        {askHref ? (
          <Link href={askHref} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[0.8125rem] font-medium text-white no-underline hover:bg-brand-deep">
            Ask about this report
          </Link>
        ) : null}
      </header>
      {run.summary ? (
        <p className="mb-0 mt-4 text-sm leading-relaxed text-ink">
          {run.summarySource === 'model' ? <span className="mr-1 rounded-full bg-info-soft px-2 py-0.5 text-[11px] text-info">Written by the property guide</span> : null}
          {run.summary}
        </p>
      ) : null}
      {run.status === 'failed' ? <p className="mb-0 mt-4 text-sm text-ink">Something went wrong before the report was finished. Nothing was emailed, and the next run tries again.</p> : null}
      {run.report?.sections.map((s) => <Section key={s.key} section={s} />)}
      {run.report ? <p className="mb-0 mt-5 text-xs text-ink-faint">Every figure is from this site&rsquo;s records, as they stood when it ran.</p> : null}
    </article>
  );
}

function Section({ section: s }: { section: ReportSection }) {
  const agent = TASK_SECTION_TEXT[s.key].agent;
  const name = (row: ReportSection['rows'][number]) =>
    row.href ? (
      <Link href={row.href} className="font-medium text-ink no-underline hover:underline">
        {row.text}
      </Link>
    ) : (
      row.text
    );
  return (
    <section className="mt-5 border-t border-line-subtle pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-semibold text-ink">{s.title}</h3>
        <span className="inline-flex items-center gap-1 rounded bg-sunken px-1.5 py-0.5 text-[0.6875rem] text-ink-soft">
          <Icon name={agentIcon(agent)} className="size-3" />
          {consumerSkill(agent).name}
        </span>
      </div>
      {s.rows.length === 0 ? null : s.columns ? (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[0.8125rem]">
            <thead>
              <tr className="text-xs text-ink-soft">
                <th className="py-1.5 pr-3 font-medium">Home</th>
                {s.columns.map((c) => (
                  <th key={c} className="whitespace-nowrap py-1.5 pr-3 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((row, i) => (
                <tr key={i} className="border-t border-line-subtle">
                  <th scope="row" className="min-w-40 py-2 pr-3 font-normal">
                    {name(row)}
                  </th>
                  {row.cells?.map((cell, j) => (
                    <td key={j} className="whitespace-nowrap py-2 pr-3 text-ink">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="m-0 mt-1 list-none p-0 text-[0.8125rem]">
          {s.rows.map((row, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 border-t border-line-subtle py-2 first:border-t-0">
              <span className="text-ink">{name(row)}</span>
              {row.detail ? <span className="text-ink-soft">{row.detail}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {s.note || !s.rows.length ? <p className="m-0 mt-2 text-[0.8125rem] text-ink-soft">{s.note ?? 'Nothing this time.'}</p> : null}
    </section>
  );
}
