'use client';

/** The header checkbox: ticks or clears every row's box in its table, as the mock's does. */
export function SelectAll() {
  return (
    <input
      type="checkbox"
      aria-label="Select all visible leads"
      onChange={(e) => {
        const table = e.currentTarget.closest('table');
        table?.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]').forEach((cb) => {
          cb.checked = e.currentTarget.checked;
        });
      }}
    />
  );
}
