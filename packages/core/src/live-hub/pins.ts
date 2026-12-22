/**
 * LIVE HUB's Shortlist (ADR 0130): which dashboards the Home shows. A display choice of one person in one browser,
 * kept in a cookie — never a permission: the list is always cut down to the dashboards `listDashboards` returned.
 */

export const HUB_PINS_COOKIE = 'hub_pins';
export const MAX_HUB_PINS = 6;
/** With nothing chosen, the Home shows the newest few. */
export const DEFAULT_HUB_PINS = 3;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cookie's ids: uuids only, no repeats, at most six. Anything else is dropped. */
export function parseHubPins(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const ids = raw.split(',').map((v) => v.trim().toLowerCase()).filter((v) => UUID.test(v));
  return [...new Set(ids)].slice(0, MAX_HUB_PINS);
}

/** The dashboards the Home shows, in the order chosen; none chosen (or none left) → the newest few. */
export function pinnedDashboards<T extends { id: string }>(rows: readonly T[], pins: readonly string[]): { rows: T[]; chosen: boolean } {
  const byId = new Map(rows.map((r) => [r.id.toLowerCase(), r]));
  const chosen = pins.map((id) => byId.get(id)).filter((r): r is T => Boolean(r));
  return chosen.length ? { rows: chosen, chosen: true } : { rows: rows.slice(0, DEFAULT_HUB_PINS), chosen: false };
}
