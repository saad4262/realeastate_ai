/**
 * What a tool is about to do, in words, sent the moment it starts: its own `label` is only known once it has finished,
 * which left the visitor with nothing to look at while it ran. The words name the place they typed, nothing it found.
 */
const STARTING: Record<string, string> = {
  get_listing: 'Opening the listing…',
  affordability_estimate: 'Working out the costs…',
  due_diligence: 'Checking the property records…',
  renovation_plan: 'Planning the renovation…',
  suburb_profile: 'Reading the suburb’s figures…',
  compare_homes: 'Putting the homes side by side…',
  explain_home: 'Reading the property’s records…',
  plan_inspections: 'Planning your inspections…',
  discover_homes: 'Looking for homes you may like…',
  find_opportunities: 'Looking for price reductions…',
  draft_message: 'Drafting your message…',
  draft_task: 'Setting up your task…',
  draft_automation: 'Setting up your alert…',
  draft_schedule: 'Setting up the schedule…',
  cancel_schedule: 'Finding that schedule…',
  floorplan_rooms: 'Reading the floorplan…',
  land_and_zoning: 'Looking up the zoning…',
  homes_that_look_like: 'Comparing photos…',
  nearby_places: 'Looking around the home…',
  watch_address: 'Getting that address ready…',
  my_watching: 'Looking at the addresses you watch…',
  my_inspection_notes: 'Looking for your inspection notes…',
  my_profile: 'Looking at your profile…',
};

export function startingLabel(name: string, input: unknown): string {
  const said = (input ?? {}) as Record<string, unknown>;
  const raw = [said.suburb, said.place].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  const place = raw?.trim().slice(0, 40);
  if (name === 'search_listings') return place ? `Searching ${place}…` : 'Searching the listings…';
  if (name === 'recent_sales') return place ? `Checking recent sales in ${place}…` : 'Checking recent sales…';
  if (name === 'resolve_location' || name === 'cheapest_near') return place ? `Looking up ${place}…` : 'Looking up the place…';
  if (name === 'suburb_profile' && place) return `Reading ${place}’s figures…`;
  return STARTING[name] ?? 'Working…';
}
