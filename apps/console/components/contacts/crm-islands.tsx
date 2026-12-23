'use client';

import type { ReactNode } from 'react';

/** A filter dropdown that applies itself: the form is a GET, so the choice lands in the URL like a typed search. */
export function FilterSelect({ name, value, label, className, children }: { name: string; value: string; label: string; className: string; children: ReactNode }) {
  return (
    <select name={name} defaultValue={value} aria-label={label} className={className} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
      {children}
    </select>
  );
}
