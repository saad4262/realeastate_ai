'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import { createMemberTaskAction, setAgentTargetAction, setMemberTaskStatusAction } from './actions';

/** One target, edited in place: a number, Save, or empty to clear. */
export function TargetForm({
  userId,
  metric,
  label,
  current,
}: {
  userId: string;
  metric: string;
  label: string;
  current: number | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [v, setV] = useState(current === null ? '' : String(current));
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await setAgentTargetAction(userId, metric, v.trim() === '' ? null : Number(v));
          if (!r.ok) toast({ variant: 'error', title: 'Not saved', description: r.error });
          else router.refresh();
        });
      }}
      style={{ display: 'flex', gap: 6, alignItems: 'center' }}
    >
      <label className={s.label} style={{ minWidth: 150 }} htmlFor={`t-${metric}`}>
        {label}
      </label>
      <input
        id={`t-${metric}`}
        className={s.input}
        style={{ marginTop: 0, maxWidth: 140 }}
        inputMode="decimal"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder="No target"
      />
      <button type="submit" className={s.btn} disabled={pending}>
        {pending ? 'Saving…' : 'Set'}
      </button>
    </form>
  );
}

/** Give a task to this person — or, from Team Chat, to whoever is picked (`people`), tied to the conversation. */
export function TaskForm({
  userId,
  listings,
  people,
  threadId,
  label = 'Give a task',
}: {
  userId?: string;
  listings: { id: string; label: string }[];
  people?: { userId: string; name: string }[];
  threadId?: string;
  label?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    title: '',
    category: '',
    listingId: '',
    dueAt: '',
    assignedTo: userId ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" className={s.btnPrimary} onClick={() => setOpen(true)}>
        <span className={s.glyph} aria-hidden>
          add_task
        </span>
        {label}
      </button>
    );
  return (
    <form
      className={s.card}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await createMemberTaskAction({
            assignedTo: f.assignedTo,
            title: f.title,
            category: f.category,
            listingId: f.listingId || null,
            dueAt: f.dueAt,
            teamThreadId: threadId ?? null,
          });
          if (!r.ok) return setError(r.error);
          toast({ variant: 'success', title: 'Task given' });
          setF({ title: '', category: '', listingId: '', dueAt: '', assignedTo: userId ?? '' });
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <div className={s.grid2}>
        {people ? (
          <label className={`${s.field} ${s.full}`}>
            <span className={s.label}>For</span>
            <select
              className={s.input}
              value={f.assignedTo}
              onChange={(e) => setF({ ...f, assignedTo: e.target.value })}
            >
              <option value="">Choose who it is for</option>
              {people.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className={`${s.field} ${s.full}`}>
          <span className={s.label}>Task / responsibility</span>
          <input
            className={s.input}
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
            placeholder="Pool barrier compliance certificate — 12 Smith St"
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>Category</span>
          <input
            className={s.input}
            value={f.category}
            onChange={(e) => setF({ ...f, category: e.target.value })}
            placeholder="Compliance"
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>Due</span>
          <input
            className={s.input}
            type="date"
            value={f.dueAt}
            onChange={(e) => setF({ ...f, dueAt: e.target.value })}
          />
        </label>
        <label className={`${s.field} ${s.full}`}>
          <span className={s.label}>Linked listing (optional)</span>
          <select
            className={s.input}
            value={f.listingId}
            onChange={(e) => setF({ ...f, listingId: e.target.value })}
          >
            <option value="">None</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <div className={s.alert} role="alert">
          {error}
        </div>
      ) : null}
      <div className={s.foot}>
        <button type="button" className={s.btn} onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={s.btnPrimary} disabled={pending}>
          {pending ? 'Saving…' : 'Give task'}
        </button>
      </div>
    </form>
  );
}

/** A task's status, changed in place. */
export function TaskStatusSelect({
  taskId,
  status,
  labels,
}: {
  taskId: string;
  status: string;
  labels: Record<string, string>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Task status"
      className={s.input}
      style={{ marginTop: 0, width: 'auto' }}
      value={status}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value;
        start(async () => {
          const r = await setMemberTaskStatusAction(taskId, next);
          if (!r.ok) toast({ variant: 'error', title: 'Not saved', description: r.error });
          router.refresh();
        });
      }}
    >
      {Object.entries(labels).map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
