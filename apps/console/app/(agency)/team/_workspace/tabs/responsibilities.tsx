import { listMemberTasks, TASK_STATUS_LABELS } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { TaskForm, TaskStatusSelect } from '../small-forms';
import { Card, day } from './ui';

export async function ResponsibilitiesTab({
  actor,
  userId,
  listings,
}: {
  actor: Actor;
  userId: string;
  listings: { id: string; label: string }[];
}) {
  const tasks = await listMemberTasks(getConsoleDb(), actor, userId);
  return (
    <div className={w.stack}>
      <div>
        <TaskForm userId={userId} listings={listings} />
      </div>
      <Card title="Assigned Responsibilities" sub="Open first, then by due date." flush>
        {tasks.length ? (
          <div className={w.tableWrap}>
            <table className={w.table}>
              <thead>
                <tr>
                  <th>Task / Responsibility</th>
                  <th>Category</th>
                  <th>Linked Agent / Listing</th>
                  <th>Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td className={w.name}>{t.title}</td>
                    <td>{t.category ?? '—'}</td>
                    <td>{[t.listing?.label, t.about?.name].filter(Boolean).join(' · ') || '—'}</td>
                    <td className={w.nowrap}>{day(t.dueAt)}</td>
                    <td>
                      <TaskStatusSelect
                        taskId={t.id}
                        status={t.status}
                        labels={TASK_STATUS_LABELS}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={w.empty}>No tasks yet. Give one with the button above.</p>
        )}
      </Card>
    </div>
  );
}
