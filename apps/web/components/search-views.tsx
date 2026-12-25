import { TabLinks } from '../app/(workspace)/search/sorting';
import { Icon, type IconName } from './icons';

/**
 * The views of a results page (ADR 0123). The view is `?view=` in the URL, like every other part of a search:
 * Back, refresh and a shared link all land on the same view. No view in the URL is the list.
 */
const VIEWS = {
  list: { label: 'List', icon: 'list' },
  map: { label: 'Map', icon: 'pin' },
  inspections: { label: 'Inspections', icon: 'calendar' },
  auctions: { label: 'Auctions', icon: 'gavel' },
} as const satisfies Record<string, { label: string; icon: IconName }>;

export type SearchView = keyof typeof VIEWS;
export type SearchKind = 'sale' | 'rent' | 'sold';

/** Buy and Build have all four; Rent has no auctions; Sold is a record, so a list and a map. */
const BY_KIND: Record<SearchKind, SearchView[]> = {
  sale: ['list', 'map', 'inspections', 'auctions'],
  rent: ['list', 'map', 'inspections'],
  sold: ['list', 'map'],
};

/** The view the URL asks for, when this kind of search has it; anything else is the list. */
export function viewOf(raw: string | undefined, kind: SearchKind): SearchView {
  return (BY_KIND[kind] as string[]).includes(raw ?? '') ? (raw as SearchView) : 'list';
}

export function ViewTabs({
  kind,
  current,
  hrefFor,
}: {
  kind: SearchKind;
  current: SearchView;
  /** The same search in another view. The list is the URL without `view`. */
  hrefFor: (view: SearchView) => string;
}) {
  return (
    <TabLinks
      label="View results as"
      current={current}
      options={BY_KIND[kind].map((v) => ({
        key: v,
        label: VIEWS[v].label,
        href: hrefFor(v),
        icon: <Icon name={VIEWS[v].icon} />,
      }))}
    />
  );
}
