'use client';

import { useFormStatus } from 'react-dom';

/**
 * A form's submit button that says it is working, so a slow server action is not clicked twice (P2-4). It reads the
 * status of the form it is inside, so `<form action={serverAction}>` stays a plain form; without JavaScript it is an
 * ordinary submit button. Shared by both apps (it was the console's data export's).
 */
export function SubmitButton({ children, pending, className, disabled }: { children: React.ReactNode; pending: string; className?: string; disabled?: boolean }) {
  const status = useFormStatus();
  return (
    <button type="submit" className={className} disabled={disabled || status.pending} aria-busy={status.pending}>
      {status.pending ? pending : children}
    </button>
  );
}
