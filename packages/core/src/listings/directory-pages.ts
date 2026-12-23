import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { agentJobTitle } from './search-sidebar';

/**
 * The agency page and the agent page (DETAIL-PAGES-PLAN step 6). Every figure is SQL over the last 12 months of this
 * site's listings (#4): counts and medians, never a score. A page exists only for an agency that is not suspended and has
 * a public listing or a sale in 12 months, and for an agent with a profile who is an active member of such an agency and
 * is named on one. Two statements per page, plus its listing lists.
 */

/** Public now, or sold (a rental: leased) in the last 12 months. */
const SHOWN = sql`(l.status in ('live', 'under_offer') or (l.status = 'sold' and l.sold_date > now() - interval '12 months'))`;
const RENTAL = sql`l.channel in ('rent', 'leased')`;
const SOLD12 = sql`l.status = 'sold' and l.sold_date > now() - interval '12 months'`;
const median = (expr: ReturnType<typeof sql>, where: ReturnType<typeof sql>) =>
  sql`round((percentile_cont(0.5) within group (order by ${expr}) filter (where ${where}))::numeric)`;
// Always used with `l.sold_date >= l.published_at`: a sale dated before its ad went up is not "-4 days advertised".
const DAYS = sql`extract(epoch from l.sold_date - l.published_at) / 86400`;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type Performance = { medianPrice: number | null; medianDays: number | null; closed: number; onMarket: number };
export type DirectoryPerson = { userId: string; name: string; photoKey: string | null; photoUrl: string | null; slug: string | null };

export type AgencyPage = {
  id: string;
  name: string;
  slug: string;
  color: string | null;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  /** Active members: "18 people work here". */
  people: number;
  sales: Performance;
  /** Median weekly rent of the leases. */
  rent: Performance;
  team: DirectoryPerson[];
};

export async function agencyPage(db: DbOrTx, slug: string): Promise<AgencyPage | null> {
  const [a] = (await db.execute(sql`
    select a.id, a.name, a.slug, a.brand_color, a.logo_url,
      (select o.address from office o where o.agency_id = a.id and o.address is not null order by o.created_at, o.id limit 1) as address,
      (select o.phone from office o where o.agency_id = a.id and o.phone is not null order by o.created_at, o.id limit 1) as phone,
      (select count(*)::int from membership m where m.agency_id = a.id and m.status = 'active' and m.removed_at is null) as people,
      s.*
    from agency a
    cross join lateral (
      select
        ${median(sql`l.sold_price`, sql`${SOLD12} and not ${RENTAL} and l.sold_price is not null`)} as sale_price,
        ${median(DAYS, sql`${SOLD12} and not ${RENTAL} and l.sold_date >= l.published_at`)} as sale_days,
        count(*) filter (where ${SOLD12} and not ${RENTAL})::int as sold,
        count(*) filter (where l.status in ('live', 'under_offer') and not ${RENTAL})::int as for_sale,
        ${median(sql`l.rent_pw`, sql`${SOLD12} and ${RENTAL} and l.rent_pw is not null`)} as rent_price,
        ${median(DAYS, sql`${SOLD12} and ${RENTAL} and l.sold_date >= l.published_at`)} as rent_days,
        count(*) filter (where ${SOLD12} and ${RENTAL})::int as leased,
        count(*) filter (where l.status in ('live', 'under_offer') and ${RENTAL})::int as for_rent,
        count(*) filter (where ${SHOWN})::int as shown
      from listing l where l.agency_id = a.id
    ) s
    where a.slug = ${slug} and a.id not in ${SUSPENDED_AGENCY_IDS}
    limit 1`)) as unknown as Record<string, unknown>[];
  if (!a || !Number(a.shown)) return null;

  const team = (await db.execute(sql`
    select la.user_id, max(la.snapshot_name) as name,
      max(case when ap.public then ap.photo_key end) as photo_key,
      max(case when ap.public then ap.photo_url end) as photo_url,
      coalesce(max(ap.slug), la.user_id::text) as slug
    from listing_agent la
    join listing l on l.id = la.listing_id and l.agency_id = ${a.id as string} and ${SHOWN}
    join membership m on m.user_id = la.user_id and m.agency_id = l.agency_id and m.status = 'active' and m.removed_at is null
    left join agent_profile ap on ap.user_id = la.user_id
    group by la.user_id
    order by count(*) desc, max(la.snapshot_name)
    limit 24`)) as unknown as { user_id: string; name: string; photo_key: string | null; photo_url: string | null; slug: string | null }[];

  return {
    id: a.id as string,
    name: a.name as string,
    slug: a.slug as string,
    color: (a.brand_color as string | null) ?? null,
    logoUrl: (a.logo_url as string | null) ?? null,
    address: (a.address as string | null) ?? null,
    phone: (a.phone as string | null) ?? null,
    people: Number(a.people),
    sales: { medianPrice: num(a.sale_price), medianDays: num(a.sale_days), closed: Number(a.sold), onMarket: Number(a.for_sale) },
    rent: { medianPrice: num(a.rent_price), medianDays: num(a.rent_days), closed: Number(a.leased), onMarket: Number(a.for_rent) },
    team: team.map((t) => ({ userId: t.user_id, name: t.name, photoKey: t.photo_key, photoUrl: t.photo_key ? null : t.photo_url, slug: t.slug })),
  };
}

export type TypeRow = { type: 'Apartments' | 'Houses' | 'Townhouses'; sold: number; medianPrice: number | null; medianDays: number | null };

export type AgentPage = {
  userId: string;
  slug: string;
  name: string;
  photoKey: string | null;
  photoUrl: string | null;
  /** Only from a public profile. */
  bio: string | null;
  specialties: string[];
  yearsExperience: number | null;
  /** The console's Role as a job title (agentJobTitle); null when unset. */
  jobTitle: string | null;
  /** The number printed on their latest public listing. */
  phone: string | null;
  agency: { id: string; name: string; slug: string; color: string | null; logoUrl: string | null };
  medianPrice: number | null;
  medianDays: number | null;
  soldAsLead: number;
  soldAsSecondary: number;
  forSale: number;
  byType: TypeRow[];
};

/** The bucket a sale is counted in on "Performance by property type". Others count in the total only. */
const BUCKET = sql`case lower(coalesce(l.property_type, p.property_type))
  when 'apartment' then 'Apartments' when 'unit' then 'Apartments' when 'studio' then 'Apartments'
  when 'house' then 'Houses' when 'townhouse' then 'Townhouses' when 'villa' then 'Townhouses' end`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `slug` is a profile's slug, or the user id of an agent with no profile (the links fall back to it), so every agent
 * on /agents has a page. The same gates either way: an active member of a live agency, named on a public listing.
 */
export async function agentPage(db: DbOrTx, slug: string): Promise<AgentPage | null> {
  const who = UUID.test(slug) ? sql`u.id = ${slug}::uuid and ap.id is null` : sql`ap.slug = ${slug}`;
  const [a] = (await db.execute(sql`
    select u.id as user_id, coalesce(ap.slug, u.id::text) as slug, ap.public,
      coalesce(nullif(ap.display_name, ''), (select max(la.snapshot_name) from listing_agent la where la.user_id = u.id)) as name,
      ap.photo_key, ap.photo_url, ap.bio, ap.specialties, ap.years_experience, ap.operational_role,
      g.id as agency_id, g.name as agency_name, g.slug as agency_slug, g.brand_color, g.logo_url,
      (select la.snapshot_phone from listing_agent la join listing l on l.id = la.listing_id
        where la.user_id = u.id and l.agency_id = g.id and ${SHOWN}
        order by coalesce(l.sold_date, l.published_at) desc nulls last limit 1) as phone,
      s.*
    from "user" u
    left join agent_profile ap on ap.user_id = u.id
    join lateral (
      -- Their current agency: an active membership in an agency that is not suspended and has them on a public listing.
      select g.* from membership m join agency g on g.id = m.agency_id
      where m.user_id = u.id and m.status = 'active' and m.removed_at is null and g.id not in ${SUSPENDED_AGENCY_IDS}
        and exists (select 1 from listing_agent la join listing l on l.id = la.listing_id
                    where la.user_id = u.id and l.agency_id = g.id and ${SHOWN})
      order by m.created_at limit 1
    ) g on true
    cross join lateral (
      select
        ${median(sql`l.sold_price`, sql`${SOLD12} and not ${RENTAL} and l.sold_price is not null`)} as sale_price,
        ${median(DAYS, sql`${SOLD12} and not ${RENTAL} and l.sold_date >= l.published_at`)} as sale_days,
        count(*) filter (where ${SOLD12} and not ${RENTAL} and la.role = 'lead')::int as sold_lead,
        count(*) filter (where ${SOLD12} and not ${RENTAL} and la.role <> 'lead')::int as sold_secondary,
        count(*) filter (where l.status in ('live', 'under_offer') and not ${RENTAL})::int as for_sale
      from listing_agent la join listing l on l.id = la.listing_id
      where la.user_id = u.id
    ) s
    where ${who}
    limit 1`)) as unknown as Record<string, unknown>[];
  if (!a) return null;

  const types = (await db.execute(sql`
    select ${BUCKET} as bucket, count(*)::int as sold,
      ${median(sql`l.sold_price`, sql`l.sold_price is not null`)} as price,
      ${median(DAYS, sql`l.sold_date >= l.published_at`)} as days
    from listing_agent la join listing l on l.id = la.listing_id join property p on p.id = l.property_id
    where la.user_id = ${a.user_id as string} and ${SOLD12} and not ${RENTAL} and ${BUCKET} is not null
    group by 1`)) as unknown as { bucket: TypeRow['type']; sold: number; price: unknown; days: unknown }[];
  const shown = a.public === true;
  return {
    userId: a.user_id as string,
    slug: a.slug as string,
    name: a.name as string,
    photoKey: shown ? ((a.photo_key as string | null) ?? null) : null,
    photoUrl: shown && !a.photo_key ? ((a.photo_url as string | null) ?? null) : null,
    bio: shown ? ((a.bio as string | null) ?? null) : null,
    specialties: shown ? ((a.specialties as string[] | null) ?? []) : [],
    yearsExperience: shown ? num(a.years_experience) : null,
    jobTitle: agentJobTitle(a.operational_role as string | null),
    phone: (a.phone as string | null) ?? null,
    agency: { id: a.agency_id as string, name: a.agency_name as string, slug: a.agency_slug as string, color: (a.brand_color as string | null) ?? null, logoUrl: (a.logo_url as string | null) ?? null },
    medianPrice: num(a.sale_price),
    medianDays: num(a.sale_days),
    soldAsLead: Number(a.sold_lead),
    soldAsSecondary: Number(a.sold_secondary),
    forSale: Number(a.for_sale),
    byType: (['Apartments', 'Houses', 'Townhouses'] as const).map((type) => {
      const t = types.find((x) => x.bucket === type);
      return { type, sold: t ? Number(t.sold) : 0, medianPrice: t ? num(t.price) : null, medianDays: t ? num(t.days) : null };
    }),
  };
}
