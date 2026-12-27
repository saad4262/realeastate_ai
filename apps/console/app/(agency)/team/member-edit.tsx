'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { DEFAULT_ROLE, MEMBER_KIND_LABELS, ROLE_LABELS, ROLES_FOR_KIND, type AssignableRole, type MemberKind } from '@repo/core/team/kinds';
import { useToast } from '@/components/toast';
import s from '@/components/team/stitch-forms.module.css';
import { editTeamMemberAction, withdrawInviteAction } from './actions';

type Details = {
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  phone: string;
  licenceNumber: string;
  /** YYYY-MM-DD or "". */
  licenceExpiry: string;
  territory: string;
  operationalRole: string;
  /** "" for none. The agency's share is 100 minus this. */
  commissionSplitAgent: string;
  role: string;
  memberKind: MemberKind;
};

type Target = { kind: 'member'; userId: string } | { kind: 'invite'; inviteId: string };

/** The old wizard's presets — only an invite sent with it (v1) still carries one. */
const PRESETS = [
  ['senior', 'Senior agent'],
  ['principal', 'Principal (admin)'],
  ['pm', 'Property manager'],
  ['cadet', 'Cadet / assistant'],
  ['custom', 'Custom'],
] as const;

function suburbsOf(text: string): string[] {
  return text
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Edit Agent / Edit Staff and withdraw an invite (ADR 0033, 0139, 0140), in the Stitch form style. Sends only what
 * changed; core makes every rule (an active member's email, your own role, an owner's role, the roles a kind may hold,
 * agent → staff while they still hold work) and its sentence is shown here as it comes.
 *
 * What shows depends on who: staff and a quick invite have no licence, territory or commission here (an agent adds
 * their own after joining); an invite sent with the old wizard keeps its preset, and changes kind or role only by
 * being sent again.
 */
export function MemberEdit({
  target,
  initial,
  isOwner,
  hasProfile,
  oldInvite,
}: {
  target: Target;
  initial: Details;
  isOwner: boolean;
  /** A member with an agent profile (agents, not staff or an owner who never was one). */
  hasProfile: boolean;
  /** An invite sent with the old five-step wizard (v1). */
  oldInvite: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Details>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isInvite = target.kind === 'invite';
  const profileFields = isInvite ? oldInvite : hasProfile;
  const commission = !isInvite && hasProfile && form.memberKind === 'agent';
  const roleFields = !oldInvite;

  const set = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => {
      if (k !== 'memberKind') return { ...f, [k]: value };
      // A kind keeps the role if it may hold it, else its least-privileged default — switching kind never makes an admin.
      const kind = value as MemberKind;
      return { ...f, memberKind: kind, role: (ROLES_FOR_KIND[kind] as readonly string[]).includes(f.role) ? f.role : DEFAULT_ROLE[kind] };
    });
  };

  function patch(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const text = ['firstName', 'lastName', 'displayName'] as const;
    for (const k of text) if (form[k].trim() !== initial[k].trim()) out[k] = form[k].trim();
    if (isInvite && form.email.trim().toLowerCase() !== initial.email.toLowerCase()) out.email = form.email.trim();
    if (profileFields) {
      for (const k of ['phone', 'licenceNumber'] as const) if (form[k].trim() !== initial[k].trim()) out[k] = form[k].trim();
      if (form.licenceExpiry !== initial.licenceExpiry) out.licenceExpiry = form.licenceExpiry || null;
      if (suburbsOf(form.territory).join('|') !== suburbsOf(initial.territory).join('|')) out.territorySuburbs = suburbsOf(form.territory);
    }
    if (oldInvite && form.operationalRole !== initial.operationalRole) out.operationalRole = form.operationalRole;
    if (roleFields && !isOwner) {
      if (form.memberKind !== initial.memberKind) out.memberKind = form.memberKind;
      if (form.role !== initial.role) out.role = form.role;
    }
    if (commission && form.commissionSplitAgent !== initial.commissionSplitAgent && form.commissionSplitAgent !== '') {
      const agent = Number(form.commissionSplitAgent);
      out.commissionSplitAgent = agent;
      out.commissionSplitAgency = 100 - agent;
    }
    return out;
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const p = patch();
    if (!Object.keys(p).length) {
      setOpen(false);
      return;
    }
    setError(null);
    start(async () => {
      const r = await editTeamMemberAction(target, p);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast({
        variant: 'success',
        title: 'Details saved',
        description: r.claimPath
          ? r.emailed
            ? 'The new invite link was emailed to the new address. The old link no longer works.'
            : 'The old link no longer works. Copy the new one from Pending invites.'
          : undefined,
      });
      setOpen(false);
      router.refresh();
    });
  }

  function withdraw() {
    if (target.kind !== 'invite') return;
    if (!window.confirm(`Withdraw ${initial.displayName}’s invite? Their link will stop working.`)) return;
    start(async () => {
      const r = await withdrawInviteAction(target.inviteId);
      if (!r.ok) {
        toast({ variant: 'error', title: 'Not withdrawn', description: r.error });
        return;
      }
      toast({ variant: 'info', title: 'Invite withdrawn', duration: 3000 });
      router.push('/team');
      router.refresh();
    });
  }

  const noun = form.memberKind === 'staff' ? 'staff member' : 'agent';

  if (!open) {
    return (
      <div className={s.root} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        <button type="button" className={s.btn} onClick={() => setOpen(true)}>
          <span className={s.glyph} aria-hidden>
            edit
          </span>
          {isInvite ? 'Edit invite' : `Edit ${noun}`}
        </button>
        {isInvite ? (
          <button type="button" className={s.btnDanger} onClick={withdraw} disabled={pending}>
            Withdraw invite
          </button>
        ) : null}
      </div>
    );
  }

  const field = (label: string, input: React.ReactNode, hint?: string, full?: boolean) => (
    <label className={`${s.field} ${full ? s.full : ''}`}>
      <span className={s.label}>{label}</span>
      {input}
      {hint ? <span className={s.hint}>{hint}</span> : null}
    </label>
  );

  return (
    <form className={`${s.root} ${s.card}`} onSubmit={save} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className={s.cardHead} style={{ marginBottom: 0 }}>
        <h3 className={s.cardTitle}>{isInvite ? 'Edit invite' : `Edit ${noun}`}</h3>
      </div>

      <div className={s.grid2}>
        {field('Legal first name', <input className={s.input} value={form.firstName} onChange={set('firstName')} disabled={!hasProfile && !isInvite} />)}
        {field('Legal last name', <input className={s.input} value={form.lastName} onChange={set('lastName')} disabled={!hasProfile && !isInvite} />)}
        {field('Display name', <input className={s.input} value={form.displayName} onChange={set('displayName')} />, undefined, true)}
        {field(
          'Email address',
          <input className={s.input} type="email" value={form.email} onChange={set('email')} disabled={!isInvite} />,
          isInvite ? 'A new address gets a new link; the old one stops working.' : 'Their sign-in address — only they can change it.',
          true,
        )}
      </div>

      {roleFields ? (
        <div className={s.grid2}>
          {field(
            'Agent or staff',
            <select className={s.input} value={form.memberKind} onChange={set('memberKind')} disabled={isOwner}>
              {(['agent', 'staff'] as const).map((k) => (
                <option key={k} value={k}>
                  {MEMBER_KIND_LABELS[k]}
                </option>
              ))}
            </select>,
            isOwner ? 'An owner is not changed here.' : form.memberKind === 'staff' ? 'Never given listings, leads or contacts by someone else.' : undefined,
          )}
          {field(
            'Role',
            <select className={s.input} value={form.role} onChange={set('role')} disabled={isOwner}>
              {isOwner ? <option value="owner">Owner</option> : null}
              {ROLES_FOR_KIND[form.memberKind].map((r: AssignableRole) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>,
          )}
        </div>
      ) : (
        <div className={s.grid2}>
          {field(
            'Role preset',
            <select className={s.input} value={form.operationalRole} onChange={set('operationalRole')}>
              {PRESETS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>,
            'Sent with the old form: to make them staff or change their role, withdraw this invite and send a new one.',
            true,
          )}
        </div>
      )}

      {profileFields ? (
        <div className={s.grid2}>
          {field('Mobile', <input className={s.input} value={form.phone} onChange={set('phone')} />)}
          {field('Licence number', <input className={s.input} value={form.licenceNumber} onChange={set('licenceNumber')} />)}
          {field('Licence expiry', <input className={s.input} type="date" value={form.licenceExpiry} onChange={set('licenceExpiry')} />)}
          {field('Territory (suburbs, comma separated)', <input className={s.input} value={form.territory} onChange={set('territory')} />)}
        </div>
      ) : null}

      {commission ? (
        <div className={s.grid2}>
          {field(
            'Agent’s commission share (%)',
            <input className={s.input} type="number" min={0} max={100} step={1} inputMode="numeric" value={form.commissionSplitAgent} onChange={set('commissionSplitAgent')} />,
            form.commissionSplitAgent !== '' && Number.isFinite(Number(form.commissionSplitAgent))
              ? `The agency keeps ${100 - Number(form.commissionSplitAgent)}%.`
              : 'Set by the agency, never by the agent.',
          )}
        </div>
      ) : null}

      {error ? (
        <div className={s.alert} role="alert">
          <span className={s.glyph} aria-hidden>
            error
          </span>
          {error}
        </div>
      ) : null}

      <div className={s.foot}>
        <button
          type="button"
          className={s.btn}
          onClick={() => {
            setForm(initial);
            setError(null);
            setOpen(false);
          }}
          disabled={pending}
        >
          Cancel
        </button>
        <button type="submit" className={s.btnPrimary} disabled={pending}>
          {pending ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
