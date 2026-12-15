'use client';

import { useState, type ReactNode } from 'react';
import { Glyph, Icon } from '../../../../../components/icons';
import { InfoPanel, type InfoTab } from '../../../../../components/info-panel';
import { deleteTaskAction } from '../actions';

/** The task's page and its right-hand panel: the page is the server's, this only opens and closes the panel. */
export function TaskView({ name, tabs, children }: { name: string; tabs: InfoTab[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  return (
    <div className="flex items-start">
      <main className="min-w-0 flex-1 px-4 pb-16 pt-2 sm:px-8 lg:pt-8">
        <div className="mx-auto max-w-3xl">
          <button
            type="button"
            onClick={() => {
              setHidden(false);
              setOpen(true);
            }}
            aria-label={`About ${name}`}
            className={`float-right grid size-9 place-items-center rounded-lg border-0 bg-transparent text-ink-soft hover:bg-sunken ${hidden ? '' : 'xl:hidden'}`}
          >
            <Glyph name="info" className="size-5" />
          </button>
          {children}
        </div>
      </main>
      <InfoPanel
        title={name}
        icon={<Icon name="hub" className="size-[18px]" />}
        docked={!hidden}
        open={open}
        onClose={() => {
          setOpen(false);
          setHidden(true);
        }}
        initialTab="activity"
        tabs={tabs}
      />
    </div>
  );
}

export function DeleteTask({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={deleteTaskAction}
      onSubmit={(e) => {
        if (!window.confirm(`Delete “${name}” and its reports? This cannot be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button className="h-8 rounded-lg border border-line bg-card px-3 font-[inherit] text-[0.8125rem] font-medium text-danger hover:border-danger">Delete</button>
    </form>
  );
}
