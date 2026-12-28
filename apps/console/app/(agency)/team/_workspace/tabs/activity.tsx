import Link from 'next/link';
import { loadMemberActivity } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { Card, when } from './ui';

export async function ActivityTab({ actor, userId }: { actor: Actor; userId: string }) {
  const items = await loadMemberActivity(getConsoleDb(), actor, userId);
  return (
    <Card
      title="Chronological Activity & Audit Log"
      sub={`Their CRM work and every team or security change by or to them · latest ${items.length}`}
      flush
    >
      {items.length ? (
        <ul className={w.timeline}>
          {items.map((i, n) => (
            <li key={`${i.at}-${n}`}>
              <span className={w.tlDot} aria-hidden />
              <span>
                {i.href ? (
                  <Link href={i.href} className={w.name}>
                    {i.text}
                  </Link>
                ) : (
                  <span className={w.fieldValue}>{i.text}</span>
                )}
                {i.detail ? (
                  <span className={w.muted} style={{ display: 'block' }}>
                    {i.detail}
                  </span>
                ) : null}
              </span>
              <span className={`${w.muted} ${w.nowrap}`}>{when(i.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={w.empty}>Nothing recorded for them yet.</p>
      )}
    </Card>
  );
}
