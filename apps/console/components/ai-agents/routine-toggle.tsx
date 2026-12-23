'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import type { AutomationRow } from '@repo/core/recurring';
import { useToast } from '@/components/toast';
import { setAutomationStatusAction } from '@/lib/automation-actions';
import { setWorkflowStatusAction } from '@/lib/workflow-actions';
import s from './ai-agents.module.css';

/**
 * A routine's on/off (ADR 0132): a repeating automation's or a workflow's own pause and resume, asked of can() again on
 * the server. Turned back on, it carries on from its next time; nothing runs twice.
 */
export function RoutineToggle({ row }: { row: Pick<AutomationRow, 'id' | 'source' | 'name' | 'state' | 'canToggle'> }) {
  const router = useRouter();
  const { toast } = useToast();
  const [on, setOn] = useState(row.state === 'active');
  const [pending, start] = useTransition();
  useEffect(() => setOn(row.state === 'active'), [row.state]);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${row.name} ${on ? 'on' : 'off'}`}
      title={row.canToggle ? undefined : 'Only its owner or an owner or admin can change this'}
      className={s.toggle}
      disabled={!row.canToggle || pending}
      onClick={() =>
        start(async () => {
          const next = !on;
          setOn(next);
          const status = next ? 'active' : 'paused';
          const r = row.source === 'workflow' ? await setWorkflowStatusAction(row.id, status) : await setAutomationStatusAction(row.id, status);
          if (!r.ok) {
            setOn(!next);
            toast({ title: 'Not changed', description: 'error' in r ? r.error : undefined, variant: 'error' });
            return;
          }
          toast({ title: `${row.name} is ${next ? 'on' : 'off'}`, variant: 'success' });
          router.refresh();
        })
      }
    />
  );
}
