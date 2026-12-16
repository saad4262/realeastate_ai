import { redirect } from 'next/navigation';

/** Scheduled tasks is a chat (ADR 0115). The address stays for old links; a task's own report page is under it. */
// Dynamic on purpose, as app/alerts/page.tsx explains.
export const dynamic = 'force-dynamic';

export default function TasksPage(): never {
  redirect('/chat?agent=tasks');
}
