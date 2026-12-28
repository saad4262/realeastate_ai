'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import {
  createTeamAction,
  deleteTeamAction,
  renameTeamAction,
  setTeamMembersAction,
} from '../_workspace/actions';

type Person = { userId: string; name: string; kind: 'agent' | 'staff' };

function useSave() {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast({ variant: 'error', title: 'Not saved', description: r.error });
      else {
        if (done) toast({ variant: 'success', title: done });
        router.refresh();
      }
    });
  return { pending, run };
}

/** ADR 0144: add a team. */
export function NewTeam() {
  const { pending, run } = useSave();
  const [name, setName] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => createTeamAction(name), 'Team added');
        setName('');
      }}
      style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}
    >
      <label className={s.field} style={{ minWidth: 220 }}>
        <span className={s.label}>New team</span>
        <input
          className={s.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Sales Team"
          maxLength={80}
        />
      </label>
      <button type="submit" className={s.btnPrimary} disabled={pending || name.trim().length < 2}>
        Add team
      </button>
    </form>
  );
}

/** ADR 0144: one team's name, members and lead, saved together. */
export function TeamEditor({
  teamId,
  name,
  memberIds,
  leadUserId,
  people,
}: {
  teamId: string;
  name: string;
  memberIds: string[];
  leadUserId: string | null;
  people: Person[];
}) {
  const { pending, run } = useSave();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(name);
  const [members, setMembers] = useState<string[]>(memberIds);
  const [lead, setLead] = useState<string>(leadUserId ?? '');
  if (!open)
    return (
      <button type="button" className={s.btn} onClick={() => setOpen(true)}>
        <span className={s.glyph} aria-hidden>
          edit
        </span>
        Edit team
      </button>
    );
  const toggle = (id: string) => {
    setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
    if (lead === id) setLead('');
  };
  return (
    <div
      className={s.card}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 10 }}
    >
      <label className={s.field}>
        <span className={s.label}>Team name</span>
        <input
          className={s.input}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
        />
      </label>
      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend className={s.label}>Members</legend>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: 6,
            marginTop: 6,
          }}
        >
          {people.map((p) => (
            <label key={p.userId} className={s.kind} style={{ padding: 8 }}>
              <input
                type="checkbox"
                checked={members.includes(p.userId)}
                onChange={() => toggle(p.userId)}
              />
              <span>
                {p.name}{' '}
                <span className={s.hint} style={{ display: 'inline' }}>
                  · {p.kind === 'staff' ? 'Staff' : 'Agent'}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className={s.field}>
        <span className={s.label}>Team lead</span>
        <select className={s.input} value={lead} onChange={(e) => setLead(e.target.value)}>
          <option value="">No lead</option>
          {people
            .filter((p) => members.includes(p.userId))
            .map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
        </select>
      </label>
      <div className={s.foot}>
        <button
          type="button"
          className={s.btnDanger}
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Delete the team “${name}”? Its members stay in the agency.`))
              run(() => deleteTeamAction(teamId), 'Team deleted');
          }}
        >
          Delete team
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className={s.btn} onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </button>
        <button
          type="button"
          className={s.btnPrimary}
          disabled={pending}
          onClick={() =>
            run(async () => {
              if (title.trim() !== name) {
                const r = await renameTeamAction(teamId, title);
                if (!r.ok) return r;
              }
              const r = await setTeamMembersAction(teamId, members, lead || null);
              if (r.ok) setOpen(false);
              return r;
            }, 'Team saved')
          }
        >
          {pending ? 'Saving…' : 'Save team'}
        </button>
      </div>
    </div>
  );
}
