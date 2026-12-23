'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useToast } from '@/components/toast';
import { setAgentFavouriteAction } from '@/lib/ai-agent-actions';
import { setSkillSwitchAction } from '@/lib/skill-actions';
import s from './ai-agents.module.css';

/**
 * The two controls on an agent's card (ADR 0132), the only parts of the directory that run in the browser. The heart is
 * this browser's favourite (a cookie); the switch is the skill's own switch, asked of can() again on the server.
 */

export function FavouriteButton({ agentKey, name, favourite }: { agentKey: string; name: string; favourite: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [shown, setShown] = useState(favourite);
  const [pending, start] = useTransition();
  useEffect(() => setShown(favourite), [favourite]);
  return (
    <button
      type="button"
      className={`${s.heart} ${shown ? s.heartOn : ''}`}
      aria-pressed={shown}
      aria-label={shown ? `Remove ${name} from My Agents` : `Add ${name} to My Agents`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const next = !shown;
          setShown(next);
          const r = await setAgentFavouriteAction(agentKey, next);
          if (!r.ok) {
            setShown(!next);
            toast({ title: 'Not changed', description: r.error, variant: 'error' });
            return;
          }
          router.refresh();
        })
      }
    >
      <span className={`${s.glyph} ${shown ? s.glyphFill : ''}`} style={{ fontSize: 16 }} aria-hidden>
        favorite
      </span>
    </button>
  );
}

export function AgentToggle({ agentKey, name, on, disabled, className }: { agentKey: string; name: string; on: boolean; disabled: boolean; className?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [shown, setShown] = useState(on);
  const [pending, start] = useTransition();
  useEffect(() => setShown(on), [on]);
  return (
    <span className={className}>
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-label={`${name} ${shown ? 'on' : 'off'}`}
        title={disabled ? 'Only an owner or admin can change this' : shown ? `Switch ${name} off` : `Switch ${name} on`}
        className={s.toggle}
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const next = !shown;
            setShown(next);
            const r = await setSkillSwitchAction(agentKey, next);
            if (!r.ok) {
              setShown(!next);
              toast({ title: 'Not changed', description: r.error, variant: 'error' });
              return;
            }
            toast({ title: `${name} is ${next ? 'on' : 'off'}`, variant: 'success' });
            router.refresh();
          })
        }
      />
    </span>
  );
}
