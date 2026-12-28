'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { DEFAULT_ROLE, MEMBER_KIND_LABELS, ROLE_LABELS, ROLES_FOR_KIND, type AssignableRole, type MemberKind } from '@repo/core/team/kinds';
import { copyText } from '@/lib/copy-text';
import s from '@/components/team/stitch-forms.module.css';
import { inviteAgentAction } from './actions';

/** Inlined at build time, so it is safe to read in a client component. */
const AGENT_ORIGIN = process.env.NEXT_PUBLIC_AGENT_URL?.replace(/\/$/, '') ?? 'http://agents.lvh.me:3001';

type Form = { memberKind: MemberKind; firstName: string; lastName: string; displayName: string; email: string; role: AssignableRole; teamId: string };
type Sent = { name: string; email: string; memberKind: MemberKind; role: AssignableRole; url: string; emailed: boolean; expiresAt: string };

const ROLE_HINT: Partial<Record<AssignableRole, string>> = {
  admin: 'Runs the agency console, manages the team and sees every contact and lead.',
  read_only: 'Looks, never changes anything.',
};

function blank(memberKind: MemberKind): Form {
  return { memberKind, firstName: '', lastName: '', displayName: '', email: '', role: DEFAULT_ROLE[memberKind], teamId: '' };
}

function whenLabel(iso: string): string {
  return new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/**
 * Add Agent / Add Staff (ADR 0141): the client's Stitch "Create New User" popup — agent or staff, legal names, email,
 * role — then what happened: the link to copy, whether the email went, when it stops working. The agent adds their
 * own mobile, licence and territory once they join.
 *
 * `trigger` (ADR 0144): the Dashboard has one "Add User" button; the Agents and Staff pages have one each.
 */
export function QuickInvite({ trigger = 'both', teams = [] }: { trigger?: 'both' | 'user' | 'agent' | 'staff'; teams?: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(blank('agent'));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [pending, start] = useTransition();
  const first = useRef<HTMLInputElement>(null);

  function show(kind: MemberKind) {
    setForm(blank(kind));
    setErrors({});
    setProblem(null);
    setSent(null);
    setCopied(null);
    setOpen(true);
  }

  function close() {
    // Pending outlives the sent screen (the action's revalidation still streams), so only an unanswered send blocks closing.
    if (pending && !sent) return;
    setOpen(false);
    if (sent) router.refresh();
  }

  useEffect(() => {
    if (!open) return;
    if (!sent) first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- close reads the latest state on each open
  }, [open, sent, pending]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => (k === 'memberKind' ? { ...f, memberKind: value as MemberKind, role: DEFAULT_ROLE[value as MemberKind] } : { ...f, [k]: value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // No zod here (ARCHITECTURE.md § 11): core validates, and names the field at fault, which is shown under it.
    const d = { v: 2 as const, ...form, email: form.email.trim().toLowerCase(), firstName: form.firstName.trim(), lastName: form.lastName.trim(), displayName: form.displayName.trim(), teamId: form.teamId || null };
    setProblem(null);
    start(async () => {
      const r = await inviteAgentAction(d);
      if (!r.ok) {
        if (r.field && r.field in form) setErrors({ [r.field as keyof Form]: r.error });
        else setProblem(r.error);
        return;
      }
      setSent({
        name: d.displayName || `${d.firstName} ${d.lastName}`,
        email: d.email,
        memberKind: d.memberKind,
        role: d.role,
        url: `${AGENT_ORIGIN}${r.claimPath}`,
        emailed: r.emailed,
        expiresAt: r.expiresAt,
      });
    });
  }

  async function copy() {
    if (!sent) return;
    // Never claim success: this link is the only way in for them.
    setCopied((await copyText(sent.url)) ? 'yes' : 'no');
  }

  const roles = ROLES_FOR_KIND[form.memberKind];
  const err = (k: keyof Form) =>
    errors[k] ? (
      <span id={`qi-${k}-error`} className={s.fieldError}>
        {errors[k]}
      </span>
    ) : null;
  const inputProps = (k: keyof Form) => ({
    id: `qi-${k}`,
    value: form[k],
    onChange: set(k),
    className: `${s.input} ${errors[k] ? s.inputBad : ''}`,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `qi-${k}-error` : undefined,
  });

  return (
    <>
      <span className={s.root} style={{ display: 'inline-flex', gap: 8 }}>
        {trigger === 'both' || trigger === 'staff' ? (
          <button type="button" className={trigger === 'staff' ? s.btnPrimary : s.btn} onClick={() => show('staff')}>
            <span className={s.glyph} aria-hidden>
              support_agent
            </span>
            Add Staff
          </button>
        ) : null}
        {trigger === 'both' || trigger === 'agent' || trigger === 'user' ? (
          <button type="button" className={s.btnPrimary} onClick={() => show('agent')}>
            <span className={s.glyph} aria-hidden>
              person_add
            </span>
            {trigger === 'user' ? 'Add User' : 'Add Agent'}
          </button>
        ) : null}
      </span>

      {open ? (
        <div
          className={`${s.root} ${s.backdrop}`}
          role="presentation"
          // Only a press that starts on the backdrop closes it, so a drag out of a field never throws the form away.
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className={s.panel} role="dialog" aria-modal="true" aria-labelledby="qi-title">
            <div className={s.head}>
              <div>
                <h2 id="qi-title" className={s.title}>
                  {sent ? (sent.emailed ? 'Invite sent' : 'Invite ready') : 'Create New User'}
                </h2>
                <p className={s.sub}>
                  {sent
                    ? `${sent.name} joins when they open the link and choose a password.`
                    : 'Add an agent or a staff member. They get a link to join that works for 72 hours.'}
                </p>
              </div>
              <button type="button" className={s.iconBtn} onClick={close} aria-label="Close">
                <span className={s.glyph} aria-hidden>
                  close
                </span>
              </button>
            </div>

            {sent ? (
              <>
                <dl className={s.facts}>
                  <dt>Name</dt>
                  <dd>{sent.name}</dd>
                  <dt>Email</dt>
                  <dd>{sent.email}</dd>
                  <dt>Joins as</dt>
                  <dd>
                    {MEMBER_KIND_LABELS[sent.memberKind]} · {ROLE_LABELS[sent.role]}
                  </dd>
                </dl>
                {sent.emailed ? (
                  <div className={s.ok} role="status">
                    <span className={s.glyph} aria-hidden>
                      mark_email_read
                    </span>
                    We emailed the link to {sent.email}.
                  </div>
                ) : (
                  <div className={s.warn} role="status">
                    <span className={s.glyph} aria-hidden>
                      warning
                    </span>
                    The email did not go. Copy the link below and send it to {sent.email} yourself.
                  </div>
                )}
                <div className={s.field}>
                  <span className={s.label}>Invite link</span>
                  <div className={s.linkRow} style={{ marginTop: 4 }}>
                    {copied === 'no' ? (
                      <input className={s.link} readOnly value={sent.url} onFocus={(e) => e.currentTarget.select()} autoFocus aria-label="Invite link" />
                    ) : (
                      <span className={s.link} title={sent.url}>
                        {sent.url}
                      </span>
                    )}
                    <button type="button" className={s.btn} onClick={() => void copy()}>
                      <span className={s.glyph} aria-hidden>
                        content_copy
                      </span>
                      {copied === 'yes' ? 'Copied' : 'Copy link'}
                    </button>
                  </div>
                  <span className={s.hint}>
                    {copied === 'no'
                      ? 'The clipboard said no — select the link and copy it by hand.'
                      : `Works until ${whenLabel(sent.expiresAt)} (72 hours). Only this link can accept it.`}
                  </span>
                </div>
                {sent.memberKind === 'agent' ? (
                  <div className={s.info}>
                    <span className={s.glyph} aria-hidden>
                      badge
                    </span>
                    They add their mobile, licence and territory themselves once they join. Commission is set when you edit them.
                  </div>
                ) : null}
                <div className={s.foot}>
                  <button type="button" className={s.btn} onClick={() => show(sent.memberKind)}>
                    Invite another
                  </button>
                  <button type="button" className={s.btnPrimary} onClick={close}>
                    Done
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <fieldset className={s.kinds}>
                  <legend className={s.label} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                    Agent or staff
                  </legend>
                  {(['agent', 'staff'] as const).map((k) => (
                    <label key={k} className={`${s.kind} ${form.memberKind === k ? s.kindOn : ''}`}>
                      <input type="radio" name="memberKind" value={k} checked={form.memberKind === k} onChange={set('memberKind')} />
                      <span>{k === 'agent' ? 'Agent (Sales / PM / Leasing)' : 'Staff (Admin / Ops / Finance)'}</span>
                    </label>
                  ))}
                </fieldset>

                <div className={s.grid2}>
                  <div className={s.field}>
                    <label className={s.label} htmlFor="qi-firstName">
                      Legal first name
                    </label>
                    <input ref={first} {...inputProps('firstName')} autoComplete="off" placeholder="e.g. Jordan" />
                    {err('firstName')}
                  </div>
                  <div className={s.field}>
                    <label className={s.label} htmlFor="qi-lastName">
                      Legal last name
                    </label>
                    <input {...inputProps('lastName')} autoComplete="off" placeholder="e.g. Ellis" />
                    {err('lastName')}
                  </div>
                  <div className={s.field}>
                    <label className={s.label} htmlFor="qi-email">
                      Email address
                    </label>
                    <input {...inputProps('email')} type="email" autoComplete="off" placeholder="jordan@agency.com.au" />
                    {err('email')}
                  </div>
                  <div className={s.field}>
                    <label className={s.label} htmlFor="qi-displayName">
                      Display name (optional)
                    </label>
                    <input
                      {...inputProps('displayName')}
                      autoComplete="off"
                      placeholder={[form.firstName, form.lastName].filter(Boolean).join(' ') || 'Their legal names'}
                    />
                    {err('displayName')}
                  </div>
                  <div className={`${s.field} ${teams.length ? '' : s.full}`}>
                    <label className={s.label} htmlFor="qi-role">
                      Role
                    </label>
                    <select {...inputProps('role')}>
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    {err('role') ??
                      (ROLE_HINT[form.role] ? (
                        <span className={s.hint}>{ROLE_HINT[form.role]}</span>
                      ) : form.memberKind === 'staff' ? (
                        <span className={s.hint}>Staff are colleagues: never given listings, leads or contacts by someone else.</span>
                      ) : null)}
                  </div>
                  {teams.length ? (
                    <div className={s.field}>
                      <label className={s.label} htmlFor="qi-teamId">
                        Team (optional)
                      </label>
                      <select {...inputProps('teamId')}>
                        <option value="">No team yet</option>
                        {teams.map((tm) => (
                          <option key={tm.id} value={tm.id}>
                            {tm.name}
                          </option>
                        ))}
                      </select>
                      {err('teamId')}
                    </div>
                  ) : null}
                </div>

                {problem ? (
                  <div className={s.alert} role="alert">
                    <span className={s.glyph} aria-hidden>
                      error
                    </span>
                    {problem}
                  </div>
                ) : null}

                <div className={s.foot}>
                  <button type="button" className={s.btn} onClick={close} disabled={pending}>
                    Cancel
                  </button>
                  <button type="submit" className={s.btnPrimary} disabled={pending}>
                    {pending ? 'Sending…' : 'Send Invitation'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
