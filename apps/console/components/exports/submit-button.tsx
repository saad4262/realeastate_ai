'use client';

import { useFormStatus } from 'react-dom';

/** A form's submit button that says it is working, so a slow server action is not clicked twice. */
export function SubmitButton({ children, pending, className, disabled }: { children: React.ReactNode; pending: string; className?: string; disabled?: boolean }) {
  const status = useFormStatus();
  return (
    <button type="submit" className={className} disabled={disabled || status.pending} aria-busy={status.pending}>
      {status.pending ? pending : children}
    </button>
  );
}
