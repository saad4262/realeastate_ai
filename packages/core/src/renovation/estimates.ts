import type { RenovationCategoryKey } from './categories';

/**
 * Renovation AI's cost ranges (ADR 0080, C3 amendment 2026-12-09). Supply and install, GST included, national (not
 * per state), from public Australian cost guides — each row only with at least two of them. A range, never a single
 * figure, and only for work whose cost a description can bound; the rest says "ask a builder". The model never sees
 * or writes these: it picks the kind of work, the buyer gives the size, this file does the sums in whole cents.
 *
 * shortcut: the figures come from the guides' search summaries of 2026-12-09; open every source page and confirm
 * its figure and date before RENOVATION_ESTIMATES=on in production.
 */
export const ESTIMATES_CHECKED_ON = '2026-12-09';
/** Past this, no figure is shown at all: a stale range is worse than none. */
export const ESTIMATES_MAX_AGE_DAYS = 548;

export type EstimateUnit = 'job' | 'm2' | 'metre' | 'each';
export type EstimateOption = { key: string; label: string; lowCents: number; highCents: number };
export type EstimateSource = { name: string; url: string };
export type EstimateRow = {
  unit: EstimateUnit;
  /** What the buyer types for a unit other than 'job': "Floor area (m²)". */
  quantityLabel: string;
  options: readonly EstimateOption[];
  /** What the range leaves out, said next to it. */
  excludes: string;
  sources: readonly EstimateSource[];
};

const $ = (dollars: number) => dollars * 100;
const opt = (key: string, label: string, low: number, high: number): EstimateOption => ({ key, label, lowCents: $(low), highCents: $(high) });

const WTD = (path: string): EstimateSource => ({ name: "What's The Damage", url: `https://whatsthedamage.com.au/${path}` });
const YP = (path: string): EstimateSource => ({ name: 'Yellow Pages', url: `https://www.yellowpages.com.au/articles/${path}` });

export const RENOVATION_ESTIMATES: Readonly<Partial<Record<RenovationCategoryKey, EstimateRow>>> = Object.freeze({
  kitchen: {
    unit: 'job',
    quantityLabel: '',
    options: [opt('standard', 'Standard', 25_000, 45_000), opt('premium', 'Premium', 40_000, 100_000)],
    excludes: 'Moving walls, structural work, permits and design fees.',
    sources: [WTD('homeowner-hub/kitchen-renovation-cost-australia/'), { name: 'Jonathan Homes', url: 'https://jonathan-homes.com.au/kitchen-renovation-costs/' }, { name: 'Homely', url: 'https://homely.com.au/advice/building/renovations/kitchen-renovation-cost' }],
  },
  bathroom: {
    unit: 'job',
    quantityLabel: '',
    options: [opt('budget', 'Budget', 5_000, 20_000), opt('standard', 'Standard', 15_000, 35_000), opt('premium', 'Premium', 35_000, 55_000)],
    excludes: 'Moving the shower, bath or toilet to a new spot can cost more; permits and asbestos removal are extra.',
    sources: [WTD('homeowner-hub/bathroom-renovation-cost-australia/'), { name: 'TFO', url: 'https://www.tfo.com.au/post/bathroom-renovation-cost/' }, { name: 'Three Birds Renovations', url: 'https://www.threebirdsrenovations.com/blog/how-much-does-a-bathroom-renovation-cost-2026' }],
  },
  laundry: {
    unit: 'job',
    quantityLabel: '',
    options: [opt('typical', 'Typical', 5_000, 25_000)],
    excludes: 'Moving the plumbing is the biggest swing; permits are extra.',
    sources: [{ name: 'Canstar (hipages data)', url: 'https://www.canstar.com.au/home-loans/laundry-renovation-cost' }, { name: 'The Quote Yard', url: 'https://www.thequoteyard.com.au/services/laundry-renovation-cost-vic' }],
  },
  flooring: {
    unit: 'm2',
    quantityLabel: 'Floor area (m²)',
    options: [opt('carpet', 'Carpet', 45, 110), opt('laminate_vinyl', 'Laminate or vinyl', 50, 110), opt('hybrid', 'Hybrid', 55, 150), opt('engineered', 'Engineered timber', 110, 220)],
    excludes: 'Taking up the old floor and levelling the subfloor are extra.',
    sources: [WTD('homeowner-hub/flooring-cost-per-m2/'), YP('timber-floors/laminate-flooring-cost'), { name: 'Oneflare', url: 'https://www.oneflare.com.au/costs/flooring' }],
  },
  deck: {
    unit: 'm2',
    quantityLabel: 'Deck area (m²)',
    options: [opt('merbau', 'Merbau timber', 280, 550), opt('composite', 'Composite', 280, 700)],
    excludes: 'Raised or sloping sites, stairs, balustrades and permits can add to it.',
    sources: [WTD('decking-cost/'), YP('carpenters-and-joiners/decking-cost-per-m2'), { name: 'Hosung', url: 'https://www.hosungdeck.com/?p=38328' }],
  },
  fencing: {
    unit: 'metre',
    quantityLabel: 'Length (metres)',
    options: [opt('colorbond', 'Colorbond, 1.8 m', 75, 170), opt('paling', 'Timber paling, 1.8 m', 80, 190)],
    excludes: 'Removing an old fence, gates, slopes and retaining are extra.',
    sources: [WTD('fencing-cost/colorbond-fencing/'), YP('fencing-contractors/colorbond-fencing-prices'), { name: 'Localsearch', url: 'https://www.localsearch.com.au/guides/fencing-supplies/cost-of-fencing-in-australia' }],
  },
  insulation: {
    unit: 'm2',
    quantityLabel: 'Ceiling area (m²)',
    options: [opt('ceiling_batts', 'Ceiling batts', 12, 35)],
    excludes: 'Removing old insulation is extra, and asbestos far more.',
    sources: [WTD('insulation-cost/'), { name: 'The Quote Yard', url: 'https://www.thequoteyard.com.au/services/insulation-repairs-and-top-up-sa' }],
  },
  lighting: {
    unit: 'each',
    quantityLabel: 'Number of downlights',
    options: [opt('led_downlight', 'LED downlight, installed', 50, 110)],
    excludes: 'Premium fittings and new wiring runs are extra.',
    sources: [YP('electricians-and-electrical-contractors/how-much-does-it-cost-to-install-downlights'), { name: 'Oneflare', url: 'https://oneflare.com.au/costs/downlight-installation' }],
  },
  heating_cooling: {
    unit: 'each',
    quantityLabel: 'Number of systems',
    options: [opt('split', 'Split system', 1_500, 5_500), opt('ducted', 'Ducted, whole home (3–4 bed)', 6_000, 30_000)],
    excludes: 'Electrical upgrades to the switchboard are extra.',
    sources: [YP('air-conditioning/how-much-does-air-conditioning-installation-cost'), { name: 'Airtasker', url: 'https://www.airtasker.com/au/costs/aircon-installation/air-conditioner-installation-cost/' }, WTD('air-conditioning-cost/')],
  },
  solar: {
    unit: 'each',
    quantityLabel: 'Number of systems',
    options: [opt('6_6kw', '6.6 kW system, after the federal rebate', 4_000, 9_800)],
    excludes: 'Batteries, premium panels and switchboard work are extra.',
    sources: [WTD('homeowner-hub/solar-system-cost-by-size/'), { name: 'WhySolar', url: 'https://www.whysolar.com.au/blog/6kw-solar-system-price-australia' }],
  },
});

const QUANTITY_MAX: Readonly<Record<EstimateUnit, number>> = { job: 1, m2: 2_000, metre: 1_000, each: 100 };

/** Are the ranges recent enough to show? Past ESTIMATES_MAX_AGE_DAYS: no. */
export function estimatesFresh(now: Date, checkedOn: string = ESTIMATES_CHECKED_ON): boolean {
  return now.getTime() - Date.parse(`${checkedOn}T00:00:00Z`) <= ESTIMATES_MAX_AGE_DAYS * 86_400_000;
}

export type CentsRange = { lowCents: number; highCents: number };

/**
 * One piece of work: the option's range times the quantity (1 for a whole job). Null for an unknown option or a
 * quantity outside what a home has. Low rounds down and high up, to the dollar, so the range only ever widens.
 */
export function estimateItem(row: EstimateRow, optionKey: string, quantity: number): CentsRange | null {
  const o = row.options.find((x) => x.key === optionKey);
  const q = row.unit === 'job' ? 1 : quantity;
  if (!o || !Number.isFinite(q) || q <= 0 || q > QUANTITY_MAX[row.unit]) return null;
  const tenths = Math.round(q * 10);
  if (tenths === 0) return null;
  return { lowCents: Math.floor((o.lowCents * tenths) / 1000) * 100, highCents: Math.ceil((o.highCents * tenths) / 1000) * 100 };
}

export const CONTINGENCY_LOW_PERCENT = 15;
export const CONTINGENCY_HIGH_PERCENT = 20;

/** The items added up, the allowance for surprises on top, and the two together — every figure to the dollar. */
export function estimateTotal(items: readonly CentsRange[]): { subtotal: CentsRange; contingency: CentsRange; total: CentsRange } {
  const subtotal = items.reduce((t, i) => ({ lowCents: t.lowCents + i.lowCents, highCents: t.highCents + i.highCents }), { lowCents: 0, highCents: 0 });
  const contingency = {
    lowCents: Math.floor((subtotal.lowCents * CONTINGENCY_LOW_PERCENT) / 10_000) * 100,
    highCents: Math.ceil((subtotal.highCents * CONTINGENCY_HIGH_PERCENT) / 10_000) * 100,
  };
  return { subtotal, contingency, total: { lowCents: subtotal.lowCents + contingency.lowCents, highCents: subtotal.highCents + contingency.highCents } };
}
