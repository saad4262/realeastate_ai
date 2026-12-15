import type { Metadata } from 'next';
import Link from 'next/link';
import { consumerSkill, consumerSkillOffMessage, listConsumerSkills, type ConsumerSkillKey } from '@repo/core/consumer-skills';
import { COMPARE_ORDER_TEXT, COMPARE_ORDERS, listTasks, MAX_TASK_SECTIONS, MAX_TASKS, stepsByAgent, stepText, TASK_SECTION_TEXT, TASK_SECTIONS, type ListedTask } from '@repo/core/tasks';
import { AU_STATES, PROPERTY_TYPES } from '@repo/core/listings';
import { AU_TIMEZONES, timezoneLabel } from '@repo/core/schedules';
import { agentIcon } from '../../../../components/agent-icons';
import { AppFrame } from '../../../../components/app-frame';
import { Icon } from '../../../../components/icons';
import { PageHead } from '../../../../components/page-head';
import { ensureConsumerAccount } from '../../../../lib/account';
import { getWebDb } from '../../../../lib/db';
import { requireWebUser } from '../../../../lib/session';
import { createTaskAction, pauseTaskAction, resumeTaskAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Scheduled tasks', robots: { index: false, follow: false } };

const STATUS: Record<string, string> = { active: 'On', paused: 'Paused', failing: 'Stopped after errors', done: 'Done' };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const field = 'box-border h-9 w-full rounded-lg border border-line bg-card px-3 font-[inherit] text-sm text-ink outline-none focus:border-brand';
const label = 'grid gap-1 text-xs font-medium text-ink-soft';

/** The steps the form offers, under the agent that does each (ADR 0114). */
const STEPS_BY_AGENT = stepsByAgent(TASK_SECTIONS);

/**
 * Scheduled tasks (ADR 0080, C8; ADR 0114): work that runs by itself, once or on a schedule, each a few agents' steps and
 * a report by email and on the task's page. Off until the buyer switches Tasks on; reading, pausing and deleting always
 * work. Two reads, together.
 */
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  await requireWebUser('/account/tasks');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const db = getWebDb();
  const actor = { userId: session.id };
  const [tasks, skills, params] = await Promise.all([listTasks(db, actor), listConsumerSkills(db, actor), searchParams]);
  const off = new Set(skills.filter((s) => !s.on).map((s) => s.key));
  const block = skills.find((s) => s.key === 'tasks')?.block ?? null;
  const error = typeof params.error === 'string' ? params.error.slice(0, 200) : null;
  const counted = tasks.filter((t) => t.status !== 'done').length;

  return (
    <AppFrame wide>
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-2 sm:px-8 lg:pt-8">
        <PageHead
          title="Scheduled tasks"
          tabs={[
            { href: '/account/tasks', label: 'Tasks', active: true },
            { href: '/account/automations', label: 'Automations', active: false },
          ]}
        />

        <div className="-mt-2 mb-5 flex flex-wrap items-center gap-2">
          <p className="m-0 min-w-0 flex-1 basis-64 text-sm text-ink-soft">Work that runs by itself and reports back, by email and here.</p>
          <span className="text-xs text-ink-soft">
            {counted} of {MAX_TASKS}
          </span>
        </div>

        {block ? (
          <p role="status" className="mb-5 rounded-xl bg-notice-soft px-4 py-3 text-sm text-ink">
            {consumerSkillOffMessage('tasks', block)}{' '}
            {block === 'switched_off' ? (
              <Link href="/account/skills?tab=all&q=tasks" className="font-semibold text-brand underline">
                Switch it on
              </Link>
            ) : null}
          </p>
        ) : (
          <>
            {error ? (
              <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className="mb-6 rounded-xl border border-line bg-card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-64">
                  <h2 className="m-0 text-[0.9375rem] font-semibold text-ink">New task</h2>
                  <p className="m-0 mt-0.5 text-[0.8125rem] text-ink-soft">Say it in your own words: &ldquo;every morning at 7, new homes in Pakenham, five of them side by side&rdquo;.</p>
                </div>
                <Link href="/chat?agent=tasks" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-4 text-[0.8125rem] font-medium text-white no-underline transition-colors hover:bg-brand-deep">
                  Tell the guide
                </Link>
              </div>
              <details open={Boolean(error)} className="mt-3 border-t border-line-subtle pt-3">
                <summary className="cursor-pointer text-[0.8125rem] font-medium text-ink-soft hover:text-ink">Or fill in a form</summary>
                <TaskForm off={off} />
              </details>
            </div>
          </>
        )}

        {tasks.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-ink-soft">No tasks yet. Yours will be here, with when each runs next and what it last found.</p>
        ) : (
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {tasks.map((t) => (
              <TaskCard key={t.id} task={t} off={off} />
            ))}
          </ul>
        )}
      </main>
    </AppFrame>
  );
}

const when = (d: Date, timeZone: string) => d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone });

function lastText({ last, timezone }: ListedTask): string {
  if (!last) return 'Not run yet';
  if (last.status === 'failed') return `${when(last.at, timezone)}: could not finish`;
  if (last.status === 'running') return 'Running now';
  return `${when(last.at, timezone)}: ${last.found === 0 ? 'nothing new' : `${last.found} ${last.found === 1 ? 'result' : 'results'}`}`;
}

function TaskCard({ task, off }: { task: ListedTask; off: ReadonlySet<ConsumerSkillKey> }) {
  const on = task.status === 'active';
  return (
    <li className="flex flex-col rounded-xl border border-line bg-card p-4 transition-shadow hover:shadow-card">
      <div className="flex items-start gap-3">
        <span className={`grid size-10 flex-none place-items-center rounded-xl bg-sunken ${on ? 'text-brand' : 'text-ink-soft'}`}>
          <Icon name={agentIcon('tasks')} className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate text-[0.9375rem] font-semibold leading-snug">
            <Link href={`/account/tasks/${task.id}`} className="text-ink no-underline hover:underline">
              {task.name}
            </Link>
          </h2>
          <p className="m-0 mt-0.5 text-[0.8125rem] text-ink-soft">{task.when}</p>
        </div>
        <span className={`flex-none rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ${on ? 'bg-success-soft text-success' : task.status === 'failing' ? 'bg-danger-soft text-danger' : 'bg-sunken text-ink-soft'}`}>{STATUS[task.status]}</span>
      </div>
      <p className="m-0 mt-3 line-clamp-2 text-[0.8125rem] leading-relaxed text-ink-soft first-letter:uppercase">{task.area}</p>
      <AgentChips steps={task.sections} off={off} />
      <dl className="m-0 mb-3 mt-3 grid gap-1 text-xs text-ink-soft">
        <div>
          <dt className="inline font-medium">Last: </dt>
          <dd className="m-0 inline">{lastText(task)}</dd>
        </div>
        {on ? (
          <div>
            <dt className="inline font-medium">Next: </dt>
            <dd className="m-0 inline">{when(task.nextRunAt, task.timezone)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-auto flex gap-2">
        <Link href={`/account/tasks/${task.id}`} className="inline-flex h-8 flex-1 items-center justify-center rounded-lg bg-sunken text-[0.8125rem] font-medium text-ink no-underline hover:bg-line-subtle">
          Open
        </Link>
        {task.status === 'done' ? null : (
          <form action={on ? pauseTaskAction : resumeTaskAction} className="flex-1">
            <input type="hidden" name="id" value={task.id} />
            <button className="h-8 w-full rounded-lg border border-line bg-card font-[inherit] text-[0.8125rem] font-medium text-ink hover:border-ink">{on ? 'Pause' : 'Resume'}</button>
          </form>
        )}
      </div>
    </li>
  );
}

/** The agents that do the steps, each once; one that is switched off says so, as the report will. */
function AgentChips({ steps, off }: { steps: ListedTask['sections']; off: ReadonlySet<ConsumerSkillKey> }) {
  return (
    <ul className="m-0 mt-3 flex list-none flex-wrap gap-1 p-0">
      {stepsByAgent(steps).map(({ agent, steps: theirs }) => (
        <li key={agent} title={theirs.map(stepText).join(', ')} className={`inline-flex items-center gap-1 rounded bg-sunken px-1.5 py-0.5 text-[0.6875rem] text-ink-soft ${off.has(agent) ? 'line-through' : ''}`}>
          <Icon name={agentIcon(agent)} className="size-3" />
          {consumerSkill(agent).name}
          {off.has(agent) ? <span className="sr-only"> (off)</span> : null}
        </li>
      ))}
    </ul>
  );
}

function TaskForm({ off }: { off: ReadonlySet<ConsumerSkillKey> }) {
  return (
    <form action={createTaskAction} className="mt-3 grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={label}>
          Name <input name="name" required maxLength={80} placeholder="Monday in Pakenham" className={field} />
        </label>
        <label className={label}>
          Suburb <input name="suburb" maxLength={80} placeholder="Pakenham" className={field} />
        </label>
        <label className={label}>
          State
          <select name="state" defaultValue="" className={field}>
            <option value="">Any</option>
            {AU_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Buying or renting
          <select name="channel" defaultValue="sale" className={field}>
            <option value="sale">Buying</option>
            <option value="rent">Renting</option>
          </select>
        </label>
        <label className={label}>
          Up to ($) <input name="priceTo" inputMode="numeric" className={field} />
        </label>
        <label className={label}>
          Bedrooms (at least)
          <select name="bedrooms" defaultValue="" className={field}>
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Kind
          <select name="type" defaultValue="" className={field}>
            <option value="">Any</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t[0]!.toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="m-0 grid gap-3 border-0 p-0 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-2 p-0 text-xs font-medium text-ink-soft">What it does (up to {MAX_TASK_SECTIONS} steps)</legend>
        {STEPS_BY_AGENT.map(({ agent, steps }) => (
          <div key={agent} className="rounded-lg border border-line-subtle p-3">
            <p className="m-0 mb-1 flex items-center gap-1.5 text-[0.8125rem] font-semibold text-ink">
              <Icon name={agentIcon(agent)} className="size-3.5 text-brand" />
              {consumerSkill(agent).name}
              {off.has(agent) ? <span className="font-normal text-ink-soft">· off, so skipped</span> : null}
            </p>
            {steps.map((s) => (
              <label key={s} className="flex items-start gap-2 py-0.5 text-[0.8125rem] text-ink">
                <input type="checkbox" name="sections" value={s} defaultChecked={s === 'new_homes'} className="mt-0.5 accent-brand" /> {TASK_SECTION_TEXT[s].pick}
              </label>
            ))}
            {agent === 'comparison' ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className={label}>
                  How many
                  <select name="compareCount" defaultValue="5" className={field}>
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className={label}>
                  Order
                  <select name="compareOrder" defaultValue="newest" className={field}>
                    {COMPARE_ORDERS.map((o) => (
                      <option key={o} value={o}>
                        {COMPARE_ORDER_TEXT[o][0]!.toUpperCase() + COMPARE_ORDER_TEXT[o].slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </div>
        ))}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={label}>
          When
          <select name="cadence" defaultValue="weekly" className={field}>
            <option value="weekly">Every week</option>
            <option value="daily">Every day</option>
            <option value="once">Once</option>
          </select>
        </label>
        <label className={label}>
          Day (weekly)
          <select name="weekday" defaultValue="1" className={field}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Time <input type="time" name="time" defaultValue="07:00" className={field} />
        </label>
        <label className={label}>
          Time zone
          <select name="timezone" defaultValue="Australia/Sydney" className={field}>
            {AU_TIMEZONES.map((z) => (
              <option key={z} value={z}>
                {timezoneLabel(z)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-[0.8125rem] text-ink">
        <input type="checkbox" name="skipEmpty" defaultChecked className="accent-brand" /> Skip the email when nothing is new
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="h-9 rounded-lg border-0 bg-brand px-4 font-[inherit] text-[0.8125rem] font-medium text-white hover:bg-brand-deep">
          Save task
        </button>
        <p className="m-0 text-xs text-ink-soft">Every figure in a report comes from this site&rsquo;s records. Nothing here ever writes to an agent.</p>
      </div>
    </form>
  );
}
