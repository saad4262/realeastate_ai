import { redirect } from 'next/navigation';

/** Automations are scheduled tasks now (ADR 0115): emails already sent link here. */
// Dynamic on purpose, as app/alerts/page.tsx explains.
export const dynamic = 'force-dynamic';

export default function AutomationsPage(): never {
  redirect('/chat?agent=tasks');
}
