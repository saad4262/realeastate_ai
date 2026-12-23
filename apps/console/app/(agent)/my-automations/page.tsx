import { redirect } from 'next/navigation';

/** The Automation Agent's pages start at Routines (ADR 0131). */
export default function Page(): never {
  redirect('/my-automations/routines');
}
