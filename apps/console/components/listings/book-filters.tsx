'use client';

import Form from 'next/form';
import Link from 'next/link';
import { Icon, typeLabel } from './stitch-ui';
import s from './stitch.module.css';

/**
 * The All Listings search and filters: a GET form, so the page stays a link (Back works, a view can be shared).
 * next/form, not a plain <form>: a plain GET form reloads the whole document (shell, fonts, sidebar) on every
 * filter change; this one navigates on the client like a Link. A select submits as soon as it changes; the search
 * submits on Enter. The caller keys it by the URL's filters, so Back resets the boxes to what the URL says.
 */
export function BookFilters({
  action,
  tab,
  q,
  type,
  agent,
  view,
  types,
  agents,
  listHref,
  gridHref,
  clearHref,
}: {
  action: string;
  tab: string;
  q: string;
  type: string;
  agent: string;
  view: 'list' | 'grid';
  types: string[];
  /** Null on the agent desk: every row there is already theirs. */
  agents: { id: string; name: string }[] | null;
  listHref: string;
  gridHref: string;
  /** Present when a search or filter is on: the same view with none. */
  clearHref?: string;
}) {
  const submit = (e: React.ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit();
  return (
    <Form action={action} role="search" aria-label="Search and filter listings" className={s.toolbar}>
      {tab !== 'all' ? <input type="hidden" name="tab" value={tab} /> : null}
      {view === 'grid' ? <input type="hidden" name="view" value="grid" /> : null}
      <div className={s.searchWrap}>
        <Icon name="search" size={18} className={s.searchIcon} />
        <input
          type="search"
          name="q"
          defaultValue={q}
          aria-label="Search listings"
          placeholder="Search by address, suburb, Listing ID (AL-00248), headline or agent..."
          className={s.searchInput}
        />
      </div>
      <select name="type" aria-label="Property Type" defaultValue={type} onChange={submit} className={s.filterSelect}>
        <option value="">Property Type</option>
        {types.map((t) => (
          <option key={t} value={t}>
            {typeLabel(t)}
          </option>
        ))}
      </select>
      {agents ? (
        <select name="agent" aria-label="Assigned Agent" defaultValue={agent} onChange={submit} className={s.filterSelect}>
          <option value="">Assigned Agent</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      ) : null}
      <div className={s.viewToggle}>
        <Link href={listHref} aria-label="Table view" aria-current={view === 'list' ? 'true' : undefined} className={`${s.viewBtn} ${view === 'list' ? s.viewBtnOn : ''}`}>
          <Icon name="view_list" size={18} />
        </Link>
        <Link href={gridHref} aria-label="Grid view" aria-current={view === 'grid' ? 'true' : undefined} className={`${s.viewBtn} ${view === 'grid' ? s.viewBtnOn : ''}`}>
          <Icon name="grid_view" size={18} />
        </Link>
      </div>
      {clearHref ? (
        <Link href={clearHref} className={s.linkSm}>
          Clear filters
        </Link>
      ) : null}
      <button type="submit" className={s.hiddenSubmit}>Search</button>
    </Form>
  );
}
