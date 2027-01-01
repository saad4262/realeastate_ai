import { desc, sql, type AnyColumn } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  vector,
} from 'drizzle-orm/pg-core';

/**
 * Postgres full-text search vector (ADR 0031). Only ever a GENERATED column:
 * Postgres keeps it current on every insert and update; nothing writes it.
 */
const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const membershipRoleEnum = pgEnum('membership_role', [
  'owner',
  'admin',
  'agent',
  'assistant',
  'property_manager',
  'read_only',
]);

export const membershipStatusEnum = pgEnum('membership_status', [
  'invited',
  'active',
  'suspended',
]);

/** ADR 0140: an agent is offered as one (assignments, rosters, public pages); staff are colleagues only. */
export const memberKindEnum = pgEnum('member_kind', ['agent', 'staff']);

export const listingChannelEnum = pgEnum('listing_channel', [
  'sale',
  'rent',
  'sold',
  'leased',
]);

export const listingStatusEnum = pgEnum('listing_status', [
  'draft',
  'pending',
  'live',
  'under_offer',
  'sold',
  'withdrawn',
]);

export const listingSourceEnum = pgEnum('listing_source', ['portal', 'reaxml', 'api']);

export const listingAgentRoleEnum = pgEnum('listing_agent_role', [
  'lead',
  'co',
  'property_manager',
]);

export const mediaKindEnum = pgEnum('media_kind', ['photo', 'floorplan', 'video', 'tour']);

export const inspectionKindEnum = pgEnum('inspection_kind', ['open', 'private', 'auction']);

/**
 * `offer` is a private offer on a property that is not on the market — it
 * arrives with an amount and no listing. See docs/adr/0012.
 */
export const leadKindEnum = pgEnum('lead_kind', [
  'enquiry',
  'inspection',
  'appraisal',
  'offer',
]);

export const leadStatusEnum = pgEnum('lead_status', [
  'new',
  'contacted',
  'qualified',
  // ADR 0107: kept warm over time — still open, like the three before it.
  'nurture',
  'closed',
]);

export const agencyStatusEnum = pgEnum('agency_status', ['active', 'suspended', 'trial']);

/** ADR 0151: which sign-in a `user` row belongs to — the console's Supabase project or the website's own. */
export const userRealmEnum = pgEnum('user_realm', ['console', 'web']);

/** App user — PK matches the auth user's id in its realm's Supabase project (ADR 0004, 0150). */
export const user = pgTable('user', {
  id: uuid('id').primaryKey(),
  /** Unique per realm (ADR 0151): one email may hold a console account and a website account. */
  email: text('email').notNull(),
  realm: userRealmEnum('realm').notNull().default('console'),
  name: text('name'),
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  /**
   * The address this person has PROVED they receive mail at, by opening a link
   * sent to it (docs/adr/0016). Not `email`: sign-up does not confirm an
   * address in this project, so `email` is only what somebody typed. A buyer's
   * conversations are matched on this, and only while it still equals `email`
   * — changing the sign-in address leaves it stale, and stale matches nothing.
   */
  verifiedEmail: text('verified_email'),
  /**
   * The last time this person's console or site was open (ADR 0052): the open
   * page pings at most once a minute. "Online" = seen in the last 5 minutes.
   */
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  /**
   * A public-site account the platform blocked (ADR 0052): Supabase refuses
   * their sign-in, the site treats them as signed out, their alerts stop.
   * Agency members are blocked through `membership` instead (ADR 0050).
   */
  blockedAt: timestamp('blocked_at', { withTimezone: true }),
  blockedReason: text('blocked_reason'),
  /** ADR 0107: their own booking page (Calendly or any https link), set on their Connectors page; `{{booking_link}}` in a template. */
  bookingUrl: text('booking_url'),
  /** When they last pressed "Mark all read" on the public site's bell; what happened after it is new. Null: never. */
  notificationsSeenAt: timestamp('notifications_seen_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [uniqueIndex('user_email_realm_key').on(t.email, t.realm)]);

export const agency = pgTable('agency', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  abn: varchar('abn', { length: 32 }),
  logoUrl: text('logo_url'),
  brandColor: varchar('brand_color', { length: 16 }),
  plan: varchar('plan', { length: 64 }).default('trial'),
  status: agencyStatusEnum('status').notNull().default('trial'),
  /**
   * The agency's own clock (ADR 0027): "today", "this week" and "this month"
   * on a dashboard mean the same for everyone looking at one screen.
   */
  timeZone: text('time_zone').notNull().default('Australia/Sydney'),
  /**
   * ADR 0026, decided Q3: whether members other than owners/admins may send
   * from the agency's connected Gmail. An owner/admin switch, on by default.
   */
  membersMayUseAgencyGmail: boolean('members_may_use_agency_gmail').notNull().default(true),
  /**
   * Set by a platform admin (ADR 0050). While `status` is `suspended` nobody in the agency can use
   * the console, its listings are off the public site and its background work waits.
   */
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspendedReason: text('suspended_reason'),
  /** When a trial ends — recorded and shown to the platform team; nothing is switched off by it yet. */
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  /**
   * PLATFORM-PLAN 3.7: this agency's outbound sends (texts, bulk email, AI call-backs) are held — set by the spike
   * check when an hour's sends or AI spend run far above its usual, cleared by an owner or admin. Nothing is lost:
   * the work waits.
   */
  sendsPausedAt: timestamp('sends_paused_at', { withTimezone: true }),
  sendsPausedReason: text('sends_paused_reason'),
  /** ADR 0092: the agency's Stripe customer (one per agency; webhooks find the agency by this, never by metadata). */
  stripeCustomerId: text('stripe_customer_id').unique(),
  /** ADR 0092: null before billing; then active, past_due or canceled, set from Stripe's subscription. */
  billingStatus: varchar('billing_status', { length: 12 }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  pastDueSince: timestamp('past_due_since', { withTimezone: true }),
  /**
   * ADR 0113: when this agency's own host ({slug}.<AGENCY_HOST_BASE>) was seen answering over its own address.
   * Null: not yet, and nobody is sent there. Set once by the `agency.host` job; `slug` is a DNS label (a CHECK in
   * migration 0115), so it can be a host at all.
   */
  hostReadyAt: timestamp('host_ready_at', { withTimezone: true }),
  /**
   * ADR 0148: when a platform admin approved this agency. Null: waiting, and nobody in it can use the console. The
   * default approves every other insert (rows from before, the archive agency, seeds); only registerAgency writes null.
   */
  approvedAt: timestamp('approved_at', { withTimezone: true }).defaultNow(),
  /** ADR 0148: why a platform admin declined it (still waiting: it can be approved later). */
  rejectedReason: text('rejected_reason'),
  ...timestamps,
});

export const office = pgTable('office', {
  id: uuid('id').primaryKey().defaultRandom(),
  agencyId: uuid('agency_id')
    .notNull()
    .references(() => agency.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: varchar('slug', { length: 120 }).notNull(),
  address: text('address'),
  phone: text('phone'),
  ...timestamps,
},
  (t) => [
    index('office_agency_id_fk_idx').on(t.agencyId),
  ],
);

export const team = pgTable('team', {
  id: uuid('id').primaryKey().defaultRandom(),
  agencyId: uuid('agency_id')
    .notNull()
    .references(() => agency.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  ...timestamps,
},
  (t) => [
    index('team_agency_id_fk_idx').on(t.agencyId),
  ],
);

export const teamMember = pgTable(
  'team_member',
  {
    teamId: uuid('team_id')
      .notNull()
      .references(() => team.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    roleInTeam: varchar('role_in_team', { length: 64 }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.teamId, t.userId] })],
);

export const membership = pgTable(
  'membership',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    officeId: uuid('office_id').references(() => office.id, { onDelete: 'set null' }),
    role: membershipRoleEnum('role').notNull(),
    /** ADR 0140. Not a permission: `can()` reads `role`. Every row before 0140 is an agent. */
    memberKind: memberKindEnum('member_kind').notNull().default('agent'),
    status: membershipStatusEnum('status').notNull().default('active'),
    invitedBy: uuid('invited_by').references(() => user.id, { onDelete: 'set null' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow(),
    /** Offboarding (ADR 0030 §5): when and by whom they were removed. Restorable for 30 days. */
    removedAt: timestamp('removed_at', { withTimezone: true }),
    removedBy: uuid('removed_by').references(() => user.id, { onDelete: 'set null' }),
    /** What the removal did (counts, where the work went, what could not be undone) — for the admin. */
    removalReport: jsonb('removal_report'),
    /**
     * ADR 0144: AG-00104 / ST-00019 on screen (the prefix is the kind). Set by the insert trigger from
     * `member_counter`, unique per agency; never reused.
     */
    memberNumber: integer('member_number'),
    /** ADR 0144: the job, for agents and staff alike. Free text the agency writes; null = not set. */
    positionTitle: varchar('position_title', { length: 120 }),
    department: varchar('department', { length: 80 }),
    employmentType: varchar('employment_type', { length: 60 }),
    reportsTo: uuid('reports_to').references(() => user.id, { onDelete: 'set null' }),
    officeExtension: varchar('office_extension', { length: 20 }),
    workingHours: varchar('working_hours', { length: 80 }),
    preferredChannel: varchar('preferred_channel', { length: 60 }),
    mandate: text('mandate'),
    approvalAuthority: text('approval_authority').array(),
    /** ADR 0145: the owner lets this admin open the HR vault. Ignored for any other role. */
    hrAccess: boolean('hr_access').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('membership_agency_id_fk_idx').on(t.agencyId),
    uniqueIndex('membership_user_agency_idx').on(t.userId, t.agencyId),
    uniqueIndex('membership_agency_number_idx').on(t.agencyId, t.memberNumber),
    index('membership_reports_to_idx').on(t.reportsTo).where(sql`reports_to is not null`),
    // ADR 0030, decided Q4: one ACTIVE agency per person.
    uniqueIndex('membership_one_active_idx').on(t.userId).where(sql`status = 'active'`),
  ],
);

export const agentInviteStatusEnum = pgEnum('agent_invite_status', [
  'pending',
  'accepted',
  'revoked',
  'expired',
]);

export const agentProfile = pgTable('agent_profile', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' })
    .unique(),
  slug: varchar('slug', { length: 160 }).notNull().unique(),
  /**
   * Legal names as they appear on the Fair Trading licence, kept apart from
   * display_name. The onboarding wizard asks for both and they were being
   * folded into user.name, which cannot be taken back apart.
   */
  firstName: text('first_name'),
  lastName: text('last_name'),
  displayName: text('display_name'),
  bio: text('bio'),
  /**
   * An externally hosted portrait — whatever URL the agency pasted in.
   *
   * Kept because rows already carry one and because an agency may host its
   * headshots anywhere. New uploads do NOT land here; they land in photo_key.
   */
  photoUrl: text('photo_url'),
  /**
   * A key in the media bucket, never a URL.
   *
   * Same rule as `media.storage_key`, for the same reason: the row must not
   * know which host is serving the file, or moving off Supabase Storage means
   * rewriting every row instead of one resolver. `mediaUrl()` in
   * packages/core/src/media is that resolver.
   *
   * Read in preference to photo_url when both are set — an upload is a
   * deliberate act and beats a link someone pasted once.
   */
  photoKey: text('photo_key'),
  languages: text('languages').array(),
  specialties: text('specialties').array(),
  yearsExperience: integer('years_experience'),
  licenceNumber: varchar('licence_number', { length: 64 }),
  licenceClass: varchar('licence_class', { length: 64 }),
  licenceExpiry: timestamp('licence_expiry', { withTimezone: true }),
  territorySuburbs: text('territory_suburbs').array(),
  territoryRadiusKm: numeric('territory_radius_km', { precision: 5, scale: 1 }),
  commissionTier: varchar('commission_tier', { length: 32 }),
  commissionSplitAgent: integer('commission_split_agent'),
  commissionSplitAgency: integer('commission_split_agency'),
  /** ADR 0144: the institute membership line (e.g. "REIV-44891 · Accredited Auctioneer"); free text. */
  reivMembership: varchar('reiv_membership', { length: 120 }),
  /** ADR 0144: CPD points done and required for `cpd_year`. The agency records them; nothing computes them. */
  cpdPoints: integer('cpd_points'),
  cpdRequired: integer('cpd_required'),
  cpdYear: integer('cpd_year'),
  operationalRole: varchar('operational_role', { length: 64 }),
  permissionFlags: jsonb('permission_flags').$type<Record<string, boolean>>(),
  public: boolean('public').notNull().default(false),
  ...timestamps,
});

/** Pending Add-Agent onboarding invite (claim on signup or when service-role provisions auth). */
export const agentInvite = pgTable('agent_invite', {
  id: uuid('id').primaryKey().defaultRandom(),
  agencyId: uuid('agency_id')
    .notNull()
    .references(() => agency.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  token: varchar('token', { length: 64 }).notNull().unique(),
  status: agentInviteStatusEnum('status').notNull().default('pending'),
  draft: jsonb('draft').notNull(),
  invitedBy: uuid('invited_by').references(() => user.id, { onDelete: 'set null' }),
  userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
  membershipId: uuid('membership_id').references(() => membership.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ...timestamps,
},
  (t) => [
    index('agent_invite_agency_id_fk_idx').on(t.agencyId),
  ],
);

/** Physical place — permanent. Never merge with listing. */
export const property = pgTable('property', {
  id: uuid('id').primaryKey().defaultRandom(),
  gnafPid: varchar('gnaf_pid', { length: 64 }),
  unit: varchar('unit', { length: 32 }),
  streetNumber: varchar('street_number', { length: 32 }),
  street: text('street'),
  suburb: text('suburb').notNull(),
  state: varchar('state', { length: 8 }).notNull().default('NSW'),
  postcode: varchar('postcode', { length: 8 }).notNull(),
  /**
   * WGS84, six decimal places — about 10 cm, far finer than a street address
   * is ever known to.
   *
   * The PostGIS column that radius search actually reads is `geom`, a STORED
   * generated column derived from this pair. It is deliberately absent from
   * this schema: Drizzle has no geography type, and a hand-modelled duplicate
   * would be a second place for the location to live. Nothing writes geom;
   * Postgres keeps it in step, and ST_DWithin reads it through raw SQL.
   */
  latitude: numeric('latitude', { precision: 9, scale: 6 }),
  longitude: numeric('longitude', { precision: 9, scale: 6 }),
  /** The provider's own id for this place, so a re-geocode is a cache hit. */
  placeId: text('place_id'),
  /**
   * The geocoder's own one-line address for the pin — "12 Campbell Parade,
   * Bondi Beach NSW 2026, Australia".
   *
   * Not a duplicate of the parts above and never parsed back into them. The
   * parts are what this platform matches and searches on; this is the exact
   * string the provider pinned, kept so an agent can see what was located and
   * so a wrong pin is visible without opening a map. Null until something
   * geocodes the row.
   */
  formattedAddress: text('formatted_address'),
  geocodedAt: timestamp('geocoded_at', { withTimezone: true }),
  /** 'google' | 'manual' — a hand-placed pin must survive a bulk re-geocode. */
  geocodeSource: varchar('geocode_source', { length: 32 }),
  propertyType: varchar('property_type', { length: 64 }),
  bedrooms: integer('bedrooms'),
  bathrooms: numeric('bathrooms', { precision: 3, scale: 1 }),
  carSpaces: integer('car_spaces'),
  landAreaSqm: numeric('land_area_sqm', { precision: 12, scale: 2 }),
  buildingAreaSqm: numeric('building_area_sqm', { precision: 12, scale: 2 }),
  yearBuilt: integer('year_built'),
  suburbId: uuid('suburb_id'),
  lgaId: uuid('lga_id'),
  schoolCatchmentIds: text('school_catchment_ids').array(),
  ...timestamps,
});

/**
 * Geocoder results, kept so the same search is never paid for twice.
 *
 * Every provider bills per lookup and rate-limits on top, and a consumer
 * typing "bondi" issues one request per keystroke. The key is the normalised
 * query, so "Bondi Beach", " bondi beach " and "BONDI BEACH" are one row.
 *
 * Nothing here is authoritative: it is a cache of somebody else's answer, and
 * deleting the whole table only costs money, never correctness.
 */
export const placeCache = pgTable(
  'place_cache',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** lower(trim(query)), or `place:<providerPlaceId>` for a detail lookup. */
    lookupKey: text('lookup_key').notNull(),
    provider: varchar('provider', { length: 32 }).notNull().default('google'),
    placeId: text('place_id'),
    /** What to show the user back — "Bondi Beach NSW 2026, Australia". */
    formatted: text('formatted').notNull(),
    /**
     * The street half of the answer.
     *
     * Held because a cache that returns less than the provider did is not a
     * cache — the second agent to pick the same address got a row with no
     * street number and watched the form blank the fields the first agent saw
     * filled.
     */
    unit: varchar('unit', { length: 32 }),
    streetNumber: varchar('street_number', { length: 32 }),
    street: text('street'),
    suburb: text('suburb'),
    state: varchar('state', { length: 8 }),
    postcode: varchar('postcode', { length: 8 }),
    latitude: numeric('latitude', { precision: 9, scale: 6 }).notNull(),
    longitude: numeric('longitude', { precision: 9, scale: 6 }).notNull(),
    /** 'address' | 'locality' | 'postcode' | 'region' — a suburb search and a
     * street search want different default radii. */
    kind: varchar('kind', { length: 32 }).notNull().default('address'),
    ...timestamps,
  },
  (t) => [uniqueIndex('place_cache_lookup_key_idx').on(t.lookupKey)],
);

/** Ad over a property — no agent_id column; use listing_agent. */
export const listing = pgTable(
  'listing',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'restrict' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'restrict' }),
    officeId: uuid('office_id').references(() => office.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => team.id, { onDelete: 'set null' }),
    channel: listingChannelEnum('channel').notNull(),
    status: listingStatusEnum('status').notNull().default('draft'),
    priceFrom: numeric('price_from', { precision: 14, scale: 2 }),
    priceTo: numeric('price_to', { precision: 14, scale: 2 }),
    priceDisplay: text('price_display'),
    rentPw: numeric('rent_pw', { precision: 12, scale: 2 }),
    availableFrom: timestamp('available_from', { withTimezone: true }),
    headline: text('headline'),
    description: text('description'),
    soldPrice: numeric('sold_price', { precision: 14, scale: 2 }),
    soldDate: timestamp('sold_date', { withTimezone: true }),
    /**
     * ADR 0138: who sold a PAST sale, by name, when they have no account here (left the agency, or never joined).
     * Set only by an import; such a listing has no listing_agent row, so no one present is credited with it.
     */
    soldByName: text('sold_by_name'),
    /**
     * The agency's own id for this listing, from its old system (ADR 0029) —
     * so a second import of the same file updates instead of duplicating.
     * Unique per agency when set.
     */
    externalId: text('external_id'),
    /** Flagged by an offboarding (ADR 0030 §5): its person left and it waits in the "Needs an owner" queue. */
    needsOwnerAt: timestamp('needs_owner_at', { withTimezone: true }),
    auctionDate: timestamp('auction_date', { withTimezone: true }),
    /** ADR 0124 (amended 2026-12-25): the reserve price, the seller's minimum, whole dollars, shown on auction cards. A figure the agency states, never derived. Named before the amendment; a rename would gain nothing. */
    auctionEstimate: numeric('auction_estimate', { precision: 14, scale: 2 }),
    /** ADR 0129: up to three highlights the agency writes for the public page (a title and one line each). Null: none. */
    highlights: jsonb('highlights').$type<{ title: string; detail: string }[]>(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    source: listingSourceEnum('source').notNull().default('portal'),
    externalRef: varchar('external_ref', { length: 128 }),
    /**
     * ADR 0075: the facts AS ADVERTISED by this listing. The address (`property`) is shared by every agency
     * and a listing never rewrites it; two agencies listing one home each say what their own ad says. Read
     * as `coalesce(listing.x, property.x)` (`listings/facts.ts`): a fact this ad leaves blank falls back to
     * what is known about the address.
     */
    propertyType: varchar('property_type', { length: 64 }),
    bedrooms: integer('bedrooms'),
    bathrooms: numeric('bathrooms', { precision: 3, scale: 1 }),
    carSpaces: integer('car_spaces'),
    landAreaSqm: numeric('land_area_sqm', { precision: 12, scale: 2 }),
    buildingAreaSqm: numeric('building_area_sqm', { precision: 12, scale: 2 }),
    yearBuilt: integer('year_built'),
    /** ADR 0099: the agent ticked "New home / house-and-land / off the plan". The Build tab searches it. */
    isNewBuild: boolean('is_new_build').notNull().default(false),
    /**
     * ADR 0139: the agency's own short number for the listing, shown as "AL-00248". Given by the `listing_number`
     * insert trigger from `listing_counter` (one row per agency, so two inserts never take one number); unique per
     * agency. Null only on a listing made before migration 0129 until `db:backfill-listing-numbers` runs. The id stays
     * the key everywhere.
     */
    listingNumber: integer('listing_number'),
    /** ADR 0139: what the agents note for each other. Console only: never selected by a public read (privacy test). */
    internalDescription: text('internal_description'),
    /** ADR 0139: the agency's interior and exterior features, beyond the three highlights. Null: none written. */
    features: jsonb('features').$type<{ interior: string[]; exterior: string[] }>(),
    /** ADR 0139: the NatHERS star rating the agency states (0–10, one decimal). Never derived. */
    nathersRating: numeric('nathers_rating', { precision: 3, scale: 1 }),
    /** ADR 0139: places nearby as the agency writes them ("Glenferrie station", "450 m"). Never computed. */
    nearbyFacilities: jsonb('nearby_facilities').$type<{ label: string; detail: string }[]>(),
    /**
     * ADR 0139: the selling authority (agency agreement). `pending` (sent, not signed), `signed` (in force until it
     * expires) or `ended` (ended early). Active and days left are worked out from the dates, never stored. Console
     * only, like every authority field.
     */
    authorityStatus: varchar('authority_status', { length: 8 }),
    authoritySignedOn: date('authority_signed_on'),
    authorityExpiresOn: date('authority_expires_on'),
    authorityRef: varchar('authority_ref', { length: 64 }),
    ...timestamps,
  },
  (t) => [
    /** ADR 0139: "AL-00248" names one listing of the agency. */
    uniqueIndex('listing_agency_number_idx').on(t.agencyId, t.listingNumber),
    /** ADR 0139: the overview's "Expiring authorities" — signed ones by expiry, per agency. */
    index('listing_authority_expiry_idx').on(t.agencyId, t.authorityExpiresOn).where(sql`authority_status = 'signed'`),
    /**
     * Postgres does not index a foreign key column, and every read that asks
     * "what has happened at this address" filters on this one — the public
     * timeline on each listing page, and both halves of the off-market gate.
     * It was a sequential scan of the whole table each time.
     */
    index('listing_property_idx').on(t.propertyId),
    /** Figures over an agency's listings by status and sale date (ADR 0036 P7): sales in a range, active now. */
    index('listing_agency_status_sold_idx').on(t.agencyId, t.status, t.soldDate),
  ],
);

/**
 * ADR 0139: the last listing number each agency gave. The `listing_number` trigger takes the next one with an upsert
 * on this row, so two inserts at once wait for each other instead of taking one number. Server only (RLS on).
 */
export const listingCounter = pgTable('listing_counter', {
  agencyId: uuid('agency_id')
    .primaryKey()
    .references(() => agency.id, { onDelete: 'cascade' }),
  last: integer('last').notNull().default(0),
});

/** ADR 0144: the last member number each agency gave; same upsert-in-a-trigger as `listing_counter`. Server only. */
export const memberCounter = pgTable('member_counter', {
  agencyId: uuid('agency_id')
    .primaryKey()
    .references(() => agency.id, { onDelete: 'cascade' }),
  last: integer('last').notNull().default(0),
});

/**
 * ADR 0144: a quarterly target the agency sets for an agent (Performance tab). `metric` is one of TARGET_METRICS in
 * core; the actual is always computed from SQL, never stored here.
 */
export const agentTarget = pgTable(
  'agent_target',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** First day of the quarter, agency-local. */
    quarterStart: date('quarter_start').notNull(),
    metric: varchar('metric', { length: 32 }).notNull(),
    target: numeric('target', { precision: 14, scale: 2 }).notNull(),
    setBy: uuid('set_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [uniqueIndex('agent_target_one_idx').on(t.agencyId, t.userId, t.quarterStart, t.metric)],
);

/**
 * ADR 0144: a responsibility given to a member (staff "Assigned Responsibilities", "Create task from chat"). Not the
 * assistant's step plans (`assistant_task`). Status: open → in_progress → done | cancelled.
 */
export const memberTask = pgTable(
  'member_task',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    assignedTo: uuid('assigned_to')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    category: varchar('category', { length: 40 }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    /** The agent it is for, when it is about someone else's work ("12 Smith St (Sarah Williams)"). */
    aboutUserId: uuid('about_user_id').references(() => user.id, { onDelete: 'set null' }),
    dueAt: timestamp('due_at', { withTimezone: true }),
    status: varchar('status', { length: 16 }).notNull().default('open'),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    /** The team message it was made from, if any (ADR 0035 thread). */
    teamThreadId: uuid('team_thread_id'),
    ...timestamps,
  },
  (t) => [
    index('member_task_assignee_idx').on(t.agencyId, t.assignedTo, t.status),
    index('member_task_listing_idx').on(t.listingId).where(sql`listing_id is not null`),
    index('member_task_about_idx').on(t.aboutUserId).where(sql`about_user_id is not null`),
  ],
);

/**
 * ADR 0145: a member's personal and payroll details, owner-only (and admins with `membership.hr_access`). The `*_enc`
 * columns hold `encryptToken` output (slot = this row + the column); `bank_account_last4` is kept plain only so the
 * masked "•••• 4821" needs no decrypt. Never in the AI schema, never exported.
 */
export const memberHr = pgTable(
  'member_hr',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    homeAddressEnc: text('home_address_enc'),
    emergencyName: text('emergency_name'),
    emergencyRelation: varchar('emergency_relation', { length: 60 }),
    emergencyPhoneEnc: text('emergency_phone_enc'),
    bankBsbEnc: text('bank_bsb_enc'),
    bankAccountEnc: text('bank_account_enc'),
    bankAccountLast4: varchar('bank_account_last4', { length: 4 }),
    superFund: text('super_fund'),
    payType: varchar('pay_type', { length: 60 }),
    leaveAnnualDays: numeric('leave_annual_days', { precision: 5, scale: 1 }),
    leavePersonalDays: numeric('leave_personal_days', { precision: 5, scale: 1 }),
    updatedBy: uuid('updated_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [uniqueIndex('member_hr_member_idx').on(t.agencyId, t.userId)],
);

/**
 * ADR 0145: an HR file (employment agreement, police check, CPD certificate, insurance). The file is in the private
 * documents bucket under `hr/<agencyId>/`; this row is its metadata. Not the AI-read `document` table.
 */
export const hrDocument = pgTable(
  'hr_document',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    category: varchar('category', { length: 40 }).notNull(),
    title: text('title').notNull(),
    reference: varchar('reference', { length: 120 }),
    issuedOn: date('issued_on'),
    expiresOn: date('expires_on'),
    status: varchar('status', { length: 24 }).notNull().default('on_file'),
    storageKey: text('storage_key'),
    uploadedBy: uuid('uploaded_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('hr_document_member_idx').on(t.agencyId, t.userId)],
);

export const listingAgent = pgTable(
  'listing_agent',
  {
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listing.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    role: listingAgentRoleEnum('role').notNull().default('lead'),
    displayOrder: integer('display_order').notNull().default(0),
    snapshotName: text('snapshot_name').notNull(),
    snapshotPhone: text('snapshot_phone').notNull(),
    snapshotEmail: text('snapshot_email').notNull(),
    ...timestamps,
  },
  (t) => [
    index('listing_agent_user_id_fk_idx').on(t.userId),
    primaryKey({ columns: [t.listingId, t.userId] }),
    /**
     * One lead agent per listing (ADR 0036 P4): at most one row at display
     * order 0. Migration 0042 renumbers existing duplicates (oldest keeps 0)
     * before creating it. Figures read the lead agent as the LOWEST order
     * (`leadAgentIdSql`), since offboarding can leave nobody at 0.
     */
    uniqueIndex('listing_agent_lead_idx').on(t.listingId).where(sql`display_order = 0`),
  ],
);

export const media = pgTable('media', {
  id: uuid('id').primaryKey().defaultRandom(),
  listingId: uuid('listing_id')
    .notNull()
    .references(() => listing.id, { onDelete: 'cascade' }),
  kind: mediaKindEnum('kind').notNull().default('photo'),
  storageKey: text('storage_key').notNull(),
  width: integer('width'),
  height: integer('height'),
  isMain: boolean('is_main').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  caption: text('caption'),
  aiTags: jsonb('ai_tags'),
  aiQualityScore: numeric('ai_quality_score', { precision: 4, scale: 2 }),
  ...timestamps,
},
  (t) => [
    index('media_listing_id_fk_idx').on(t.listingId),
  ],
);

/**
 * Visual Search AI (ADR 0080, C9 decisions 8–11): one image vector per listing photo, from Voyage
 * `voyage-multimodal-3.5`, in our own Postgres. A vector exists only while its listing is public — the embedding
 * batch removes the rest each tick, and every search joins the public filter anyway. `listing_id` is carried so the
 * buyer's filters apply before the vectors order anything. No score is ever shown.
 */
export const mediaEmbedding = pgTable(
  'media_embedding',
  {
    mediaId: uuid('media_id')
      .primaryKey()
      .references(() => media.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listing.id, { onDelete: 'cascade' }),
    /** Which model wrote it; a new model version is a re-embed, never a mix in one search. */
    model: varchar('model', { length: 48 }).notNull(),
    embedding: vector('embedding', { dimensions: 1024 }).notNull(),
    embeddedAt: timestamp('embedded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('media_embedding_listing_idx').on(t.listingId), index('media_embedding_vector_idx').using('hnsw', t.embedding.op('vector_cosine_ops'))],
);

/**
 * A public listing's price, before and after an agency changed it (ADR 0080, C2 decision 4). Written by the
 * `listing_price_change` trigger on every path that edits a price (the form, an import, the assistant), and
 * only once the listing has been public — a draft's edits are not history. Read by Due-Diligence AI as
 * "price changes since we began recording". Nothing before migration 0082 exists.
 */
export const listingPriceChange = pgTable(
  'listing_price_change',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listing.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    oldDisplay: text('old_display'),
    oldFrom: numeric('old_from', { precision: 14, scale: 2 }),
    oldTo: numeric('old_to', { precision: 14, scale: 2 }),
    newDisplay: text('new_display'),
    newFrom: numeric('new_from', { precision: 14, scale: 2 }),
    newTo: numeric('new_to', { precision: 14, scale: 2 }),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('listing_price_change_agency_id_fk_idx').on(t.agencyId),
    index('listing_price_change_listing_idx').on(t.listingId, t.changedAt)],
);

export const inspection = pgTable('inspection', {
  id: uuid('id').primaryKey().defaultRandom(),
  listingId: uuid('listing_id')
    .notNull()
    .references(() => listing.id, { onDelete: 'cascade' }),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  kind: inspectionKindEnum('kind').notNull().default('open'),
  /** Who entered it (ADR 0081). Null on a row from the import or from before this column. */
  createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [uniqueIndex('inspection_listing_starts_idx').on(t.listingId, t.startsAt)]);

/**
 * Somebody wanting to talk to an agency about an address.
 *
 * Anchored to the PROPERTY, not to the ad. An enquiry arrives through a live
 * listing and a private offer arrives with no listing at all — the address is
 * the only thing both have — so `property_id` is the required key and
 * `listing_id` records which ad brought it in, if an ad did. See docs/adr/0012.
 *
 * `property_id` is `restrict` while `agency_id` is `cascade`, and the asymmetry
 * is deliberate: deleting an agency is a decision about that agency's own data,
 * but a property outlives every ad written against it (#1) and so does a third
 * party's offer on it. `listing_id` stays `cascade` — losing "which ad" when the
 * ad is deleted is correct, and it is why an offer must never hang off one.
 */
export const lead = pgTable(
  'lead',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'restrict' }),
    /** Null for an approach that came through no advertisement. */
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    message: text('message'),
    kind: leadKindEnum('kind').notNull().default('enquiry'),
    status: leadStatusEnum('status').notNull().default('new'),
    /**
     * How a closed lead ended (ADR 0134, migration 0126): 'converted' or 'lost', or null — still open, or closed before
     * outcomes were kept. Only set while status is 'closed' (lead_outcome_check). Status stays the open/closed truth,
     * so every "is it open" rule and the workflows' `lead.status_changed` stay as they were.
     */
    outcome: varchar('outcome', { length: 9 }),
    /**
     * Where it came from (ADR 0040): `website` (an enquiry or offer from the
     * public site — every lead before this column) or `manual` (recorded by a
     * member in the console or through the assistant).
     */
    source: varchar('source', { length: 16 }).notNull().default('website'),
    /**
     * What the visitor offered, on a lead that is an offer.
     *
     * Their own figure, stored as they typed it — never computed, estimated or
     * compared to anything (#4). Null on every other kind of lead; the rule that
     * an offer carries one lives in createPrivateOffer, not in a CHECK, because
     * a constraint naming 'offer' cannot be added in the same migration that
     * adds the enum value.
     */
    offerAmount: numeric('offer_amount', { precision: 14, scale: 2 }),
    /**
     * ADR 0139: an offer's terms and where it stands, on `kind = 'offer'` only (lead_offer_terms_check). The buyer's
     * or the agent's own figures, as entered, never derived. Status: `under_review` (null on an offer made before
     * migration 0129 reads the same), `accepted`, `countered` (with the counter figure) or `declined`.
     */
    offerStatus: varchar('offer_status', { length: 12 }),
    offerCounterAmount: numeric('offer_counter_amount', { precision: 14, scale: 2 }),
    offerUnconditional: boolean('offer_unconditional'),
    offerDepositPct: numeric('offer_deposit_pct', { precision: 5, scale: 2 }),
    offerFinanceDays: integer('offer_finance_days'),
    offerSettlementDays: integer('offer_settlement_days'),
    assignedTo: uuid('assigned_to').references(() => user.id, { onDelete: 'set null' }),
    /** Flagged by an offboarding (ADR 0030 §5): its person left and it waits in the "Needs an owner" queue. */
    needsOwnerAt: timestamp('needs_owner_at', { withTimezone: true }),
    /**
     * The person behind it (ADR 0018). Set by the `lead` insert trigger through
     * `public.contact_upsert`, matched on email; nullable only so the column
     * could be added before the backfill.
     */
    contactId: uuid('contact_id').references((): AnyPgColumn => contact.id, { onDelete: 'set null' }),
    /**
     * ADR 0114: the browser (`lah_vid`, ADR 0111) a signed-out enquiry came from, set by the server from the cookie —
     * never the form. Ties what that browser did on this agency's listings before it enquired to the contact.
     */
    visitorId: uuid('visitor_id').references((): AnyPgColumn => siteVisitor.id, { onDelete: 'set null' }),
    /**
     * ADR 0078 ("AI understands"): written by the understanding job, never by the model directly. `ai_intent`:
     * buyer | seller | landlord | tenant | investor | general | not_sure. `ai_qualification`: the why's, the
     * facts kept with the enquiry's words they were found in, and what was dropped. All CHECKed.
     */
    aiSummary: text('ai_summary'),
    aiIntent: text('ai_intent'),
    aiQualification: jsonb('ai_qualification'),
    /** high | normal. */
    aiUrgency: varchar('ai_urgency', { length: 8 }),
    /** done | not_sure | off | budget | no_text | failed — null until the job has looked at it. */
    aiStatus: varchar('ai_status', { length: 12 }),
    aiUnderstoodAt: timestamp('ai_understood_at', { withTimezone: true }),
    /** Full-text of the enquiry message (ADR 0031). Generated; never written. */
    searchTsv: tsvector('search_tsv').generatedAlwaysAs(sql`to_tsvector('english', coalesce(message, ''))`),
    ...timestamps,
  },
  (t) => [
    index('lead_listing_id_fk_idx').on(t.listingId),
    index('lead_assigned_to_fk_idx').on(t.assignedTo),
    index('lead_user_id_fk_idx').on(t.userId),
    index('lead_search_idx').using('gin', t.searchTsv),
    /** The agency inbox: their leads, newest first. There was no index at all. */
    index('lead_agency_created_idx').on(t.agencyId, desc(t.createdAt)),
    /** Every approach ever made about one address, which is the point of #1. */
    index('lead_property_idx').on(t.propertyId),
    index('lead_contact_idx').on(t.contactId),
    index('lead_visitor_idx').on(t.visitorId).where(sql`${t.visitorId} is not null`),
  ],
);

/** Which way a message went: from outside to the agency, or from the agency out. */
export const mailDirectionEnum = pgEnum('mail_direction', ['in', 'out']);

/**
 * Where a message was written: `console` — an agent in the inbox; `email` — an
 * agent's reply from their own mail client, relayed; `website` — the buyer,
 * answering from their messages page instead of their mail app.
 */
export const mailChannelEnum = pgEnum('mail_channel', ['console', 'email', 'website']);

/** `received` is every inbound row. The other three are an outbound send's life. */
export const mailStatusEnum = pgEnum('mail_status', ['received', 'queued', 'sent', 'failed']);

/**
 * One email conversation with somebody outside the agency. See docs/adr/0016.
 *
 * Every lead has exactly one, made by a trigger on `lead` insert — so neither
 * lead write path had to change, and a lead written by a script or the seed
 * gets its conversation too. A thread with no lead is mail that arrived at the
 * agency's own address about nothing we know of.
 *
 * Status and assignee are NOT here. On a lead thread they are the lead's, read
 * through the join: two columns saying who owns one conversation is two
 * answers to one question.
 */
export const mailThread = pgTable(
  'mail_thread',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    /** Unique: one conversation per lead. Null for mail to the agency's own address. */
    leadId: uuid('lead_id')
      .unique()
      .references(() => lead.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    /** Lower-cased on write, so matching a buyer's sign-in email is an equality. */
    contactEmail: text('contact_email').notNull(),
    contactName: text('contact_name'),
    /**
     * The contact this conversation is with (ADR 0018) — the lead's, copied by
     * the thread trigger, or matched on `contact_email` for mail to the
     * agency's own address. What lets such a thread be read by the contact's
     * agent rather than by admins only.
     */
    contactId: uuid('contact_id').references((): AnyPgColumn => contact.id, { onDelete: 'set null' }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * The last time somebody OUTSIDE wrote. Unread is "this is newer than when
     * you last opened it" — so your own reply never marks a thread unread for you.
     */
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    index('mail_thread_agency_idx').on(t.agencyId, desc(t.lastMessageAt)),
    index('mail_thread_contact_idx').on(t.contactEmail),
    index('mail_thread_contact_id_idx').on(t.contactId),
  ],
);

/**
 * One email, in or out.
 *
 * The opening message of a lead thread is NOT a row here — it is `lead.message`,
 * rendered first. Copying it would be a second record of what the buyer wrote.
 *
 * `html` is stored as received and is NEVER put into a page as markup: the
 * console renders it in a sandboxed iframe (ADR 0016 §5).
 */
export const mailMessage = pgTable(
  'mail_message',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => mailThread.id, { onDelete: 'cascade' }),
    /** Denormalised so the RLS policy is readable without a join. */
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    direction: mailDirectionEnum('direction').notNull(),
    /** Only on `out`: written in the console, or relayed from an agent's own mail. */
    channel: mailChannelEnum('channel'),
    status: mailStatusEnum('status').notNull(),
    fromEmail: text('from_email').notNull(),
    fromName: text('from_name'),
    toEmails: text('to_emails').array().notNull().default(sql`'{}'::text[]`),
    subject: text('subject').notNull(),
    /** Plain text, always present. What lists, previews and relays use. */
    text: text('text').notNull().default(''),
    /** Inbound only, as received. Sandboxed on display, never trusted. */
    html: text('html'),
    /** The member who wrote it, on an outbound message. */
    sentBy: uuid('sent_by').references(() => user.id, { onDelete: 'set null' }),
    /**
     * Resend's id. Unique, which is what makes a webhook delivered twice a
     * no-op rather than a duplicated message. Postgres treats NULLs as
     * distinct, so a queued send with no id yet does not collide.
     */
    providerId: text('provider_id').unique(),
    /**
     * The RFC 5322 Message-ID of a received message, so our answer can carry
     * `In-Reply-To` and land under it in the buyer's client. Never used to
     * ROUTE mail: a header anybody can write is not a key to a conversation —
     * only the signed Reply-To is.
     */
    rfcMessageId: text('rfc_message_id'),
    /** `[{ filename, contentType, size }]` — what arrived. The files themselves become `document` rows (ADR 0053 §7). */
    attachments: jsonb('attachments').notNull().default(sql`'[]'::jsonb`),
    /**
     * When the document tick fetched this inbound message's attachments from Resend and stored
     * the ones it keeps (ADR 0053 §7). Set once, whatever was kept, so a message is tried once.
     */
    attachmentsStoredAt: timestamp('attachments_stored_at', { withTimezone: true }),
    /** Why a send failed. Never shown to the buyer. */
    error: text('error'),
    /**
     * What sort of email the platform composed, when it composed it — e.g.
     * `appointment_invitation`. Null for a person's own reply in a
     * conversation. Templated mail counts against the daily sending limits
     * (`email/limits.ts`); a reply to a buyer never does.
     */
    kind: varchar('kind', { length: 32 }),
    /**
     * How it actually left (ADR 0026): `resend` (the platform sender) or
     * `gmail` (a connected Gmail, send-only). Null until a send was tried,
     * and on rows from before Gmail existed (all platform).
     */
    sentVia: varchar('sent_via', { length: 16 }),
    /** The Gmail account it went (or tried to go) through. Gone with the connection. */
    senderAccountId: uuid('sender_account_id').references(() => integrationAccount.id, { onDelete: 'set null' }),
    /**
     * A delivery's claim (ADR 0039 Phase 1): set, guarded, before the provider is
     * called, so two deliveries of one queued row never both send. A claim older
     * than the stale window belongs to a delivery that died; the next one may
     * take it, reusing the same provider idempotency key.
     */
    sendStartedAt: timestamp('send_started_at', { withTimezone: true }),
    /** Which try this is: a person's Retry is a new try (a new idempotency key); a crash recovery is not. */
    sendAttempt: integer('send_attempt').notNull().default(0),
    /** Full-text of subject + body (ADR 0031). Generated; never written. */
    searchTsv: tsvector('search_tsv').generatedAlwaysAs(sql`to_tsvector('english', coalesce(subject, '') || ' ' || coalesce(text, ''))`),
    ...timestamps,
  },
  (t) => [
    index('mail_message_thread_idx').on(t.threadId, t.createdAt),
    index('mail_message_search_idx').using('gin', t.searchTsv),
    /** Figures over an agency's mail in a range (ADR 0036 P7). */
    index('mail_message_agency_created_idx').on(t.agencyId, t.createdAt),
  ],
);

/** When each member last opened each thread. Unread is per person, not per agency. */
export const mailRead = pgTable(
  'mail_read',
  {
    threadId: uuid('thread_id')
      .notNull()
      .references(() => mailThread.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.threadId, t.userId] })],
);

/**
 * When a BUYER last opened one of their conversations on the website
 * (ADR 0035 §2). Separate from `mail_read`, which is the agency's members.
 */
export const mailCustomerRead = pgTable(
  'mail_customer_read',
  {
    threadId: uuid('thread_id')
      .notNull()
      .references(() => mailThread.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.threadId, t.userId] })],
);

// ── Team messages (docs/adr/0035) ───────────────────────────────────────────

/**
 * A conversation between members of one agency. Never a `mail_thread`: an
 * internal message must not be able to reach the buyer portal or the contact
 * inbox, so it does not share their tables.
 */
export const teamThread = pgTable(
  'team_thread',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [index('team_thread_agency_idx').on(t.agencyId, desc(t.lastMessageAt))],
);

/** Who is on a team conversation — the only people who may read it — and when each last opened it. */
export const teamThreadMember = pgTable(
  'team_thread_member',
  {
    threadId: uuid('thread_id')
      .notNull()
      .references(() => teamThread.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.threadId, t.userId] }), index('team_thread_member_user_idx').on(t.userId)],
);

/** One message on a team conversation. Plain text, written in the console or answered from a mail client. */
export const teamMessage = pgTable(
  'team_message',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => teamThread.id, { onDelete: 'cascade' }),
    /** Denormalised, like mail_message, so tenancy is readable without a join. */
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id').references(() => user.id, { onDelete: 'set null' }),
    /** `console`, or `email` when answered from a mail client. */
    channel: varchar('channel', { length: 16 }).notNull().default('console'),
    text: text('text').notNull(),
    /** A received email's id: a webhook delivered twice stores once. */
    providerId: text('provider_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('team_message_agency_id_fk_idx').on(t.agencyId),
    index('team_message_thread_idx').on(t.threadId, t.createdAt)],
);

// ── Contacts (docs/adr/0018) ────────────────────────────────────────────────

/** How the agency first met this person. */
export const contactSourceEnum = pgEnum('contact_source', [
  'enquiry',
  'offer',
  'email',
  'manual',
  'import',
]);

/** What a person is to the agency. A tag, not a separate table of people. */
export const contactRoleKindEnum = pgEnum('contact_role_kind', [
  'seller',
  'buyer',
  'landlord',
  'tenant',
  'investor',
  // ADR 0061 (ROADMAP 1.5): the brief's other relationships.
  'prospect',
  'past_client',
  'referral_partner',
]);

/** Whether somebody chose a tag, or it was read off what the person did. */
export const contactTagSourceEnum = pgEnum('contact_tag_source', ['manual', 'inferred']);

/** What a person is to an address. "Enquired about" is NOT here — that is `lead`. */
export const contactPropertyRelationEnum = pgEnum('contact_property_relation', [
  'owner',
  'vendor',
  'landlord',
  'tenant',
  'interested',
  'other',
]);

/** Who did a thing on a contact's timeline. */
export const activityActorTypeEnum = pgEnum('activity_actor_type', ['user', 'system', 'skill', 'ai']);

/**
 * The text the contacts directory searches (ADR 0079): name, email, phone, suburb and street. One expression, so one
 * trigram index (PLATFORM-PLAN 1.12) serves the search; the query must use this same function for the index to apply.
 */
export const contactSearchText = (c: Record<'name' | 'email' | 'phone' | 'addressSuburb' | 'addressLine', AnyColumn>) =>
  sql`(coalesce(${c.name}, '') || ' ' || coalesce(${c.email}, '') || ' ' || coalesce(${c.phone}, '') || ' ' || coalesce(${c.addressSuburb}, '') || ' ' || coalesce(${c.addressLine}, ''))`;

/**
 * One person the agency deals with, whatever they are to it (ADR 0018).
 *
 * Per agency, deliberately: the same buyer approaching two agencies is two
 * contacts, because each agency's notes, assignments and consent are its own.
 *
 * Made automatically by `public.contact_upsert`, which the `lead` and
 * `mail_thread` insert triggers call — so an enquiry, an offer and an email to
 * the agency address all land on the same person, matched on email. A phone
 * match with a different email is never merged; it is shown as a possible
 * duplicate (`phone_key`) for an admin to decide.
 *
 * A merge never deletes: the losing row keeps its id with `merged_into_id` set,
 * so every old link still resolves.
 */
export const contact = pgTable(
  'contact',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Lower-cased and trimmed on every write, so a match is an equality. */
    email: text('email'),
    /** As typed. */
    phone: text('phone'),
    /**
     * Digits only, Australian numbers in international form — `0412 345 678`
     * and `+61 412 345 678` are both `61412345678`. Postgres computes it from
     * `phone` (`public.au_phone_key`); nothing writes it. For duplicate
     * suggestions only, never for an automatic merge.
     */
    phoneKey: text('phone_key').generatedAlwaysAs(sql`public.au_phone_key(phone)`),
    /**
     * Where this person lives (ADR 0079) — their own address, not a property:
     * it never makes or touches a `property` row (`contact_property` is for
     * homes they own, sell or rent). The street part ("3/12 Campbell Parade");
     * an import with one address column puts the whole address here.
     */
    addressLine: text('address_line'),
    addressSuburb: text('address_suburb'),
    addressState: varchar('address_state', { length: 8 }),
    addressPostcode: varchar('address_postcode', { length: 8 }),
    /** The picker's pin when it gave one; never geocoded on the server. */
    addressLatitude: numeric('address_latitude', { precision: 9, scale: 6 }),
    addressLongitude: numeric('address_longitude', { precision: 9, scale: 6 }),
    /** The agent whose contact this is. They may edit it in full. */
    assignedTo: uuid('assigned_to').references(() => user.id, { onDelete: 'set null' }),
    /** Flagged by an offboarding (ADR 0030 §5): its person left and it waits in the "Needs an owner" queue. */
    needsOwnerAt: timestamp('needs_owner_at', { withTimezone: true }),
    /** Their website account, when an offer told us (offers need a sign-in). */
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    source: contactSourceEnum('source').notNull().default('manual'),
    /** What should happen next with this person, in the agent's words. */
    nextAction: text('next_action'),
    nextActionAt: timestamp('next_action_at', { withTimezone: true }),
    /**
     * When this person agreed to marketing email, and how we know. Null means
     * NO consent: an enquiry is not consent (the user's decision, 2026-10-05).
     * A dated, attributed fact, because the Spam Act asks who consented and when.
     */
    marketingConsentAt: timestamp('marketing_consent_at', { withTimezone: true }),
    marketingConsentNote: text('marketing_consent_note'),
    marketingConsentBy: uuid('marketing_consent_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    /**
     * ADR 0116: consent to match their email and phone, hashed, with the agency's ad accounts (Meta, Google) — a
     * separate thing from marketing email: it sends their details, hashed, overseas (APP 6, APP 8). A dated,
     * attributed fact like the one above; withdrawn clears it. An email opt-out wins over it too.
     */
    adAudienceConsentAt: timestamp('ad_audience_consent_at', { withTimezone: true }),
    adAudienceConsentNote: text('ad_audience_consent_note'),
    adAudienceConsentBy: uuid('ad_audience_consent_by').references((): AnyPgColumn => user.id, { onDelete: 'set null' }),
    /** When they asked to receive no more marketing. Wins over consent. */
    emailOptOutAt: timestamp('email_opt_out_at', { withTimezone: true }),
    /**
     * Put away by a person — spam, a duplicate nobody wants to merge, somebody
     * gone. Hidden from the directory's default view; nothing else changes and
     * nothing is deleted. A new enquiry from them still lands on this row.
     */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    archivedBy: uuid('archived_by').references(() => user.id, { onDelete: 'set null' }),
    /** Set on the losing side of a merge. Such a row is never listed. */
    mergedIntoId: uuid('merged_into_id').references((): AnyPgColumn => contact.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    /** ADR 0107: free words on a person ("Cold", "VIP"), by hand or by a workflow; at most 20, each once whatever its case. */
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    /** ADR 0135: how likely they are to act, a person's judgement — `very_likely | likely | moderate | low` (a CHECK); null = not said. */
    likelihood: varchar('likelihood', { length: 11 }),
    ...timestamps,
  },
  (t) => [
    /**
     * One live contact per address per agency — what makes the trigger's
     * upsert an upsert. Partial: a merged row keeps its old email without
     * blocking the survivor, and a contact may have no email at all.
     */
    uniqueIndex('contact_agency_email_idx')
      .on(t.agencyId, t.email)
      .where(sql`email is not null and merged_into_id is null`),
    index('contact_agency_phone_key_idx').on(t.agencyId, t.phoneKey),
    index('contact_agency_assigned_idx').on(t.agencyId, t.assignedTo),
    index('contact_agency_created_idx').on(t.agencyId, desc(t.createdAt)),
    index('contact_search_trgm_idx').using('gin', sql`${contactSearchText(t)} extensions.gin_trgm_ops`),
  ],
);

export const contactRole = pgTable(
  'contact_role',
  {
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contact.id, { onDelete: 'cascade' }),
    role: contactRoleKindEnum('role').notNull(),
    source: contactTagSourceEnum('source').notNull().default('manual'),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.contactId, t.role] }),
    /** "Every seller" is a filter on the directory. */
    index('contact_role_role_idx').on(t.role, t.contactId),
  ],
);

/**
 * A person's tie to an address that is not an enquiry: they own it, are
 * selling it, rent it. Enquiries are read from `lead.property_id`, never
 * copied here — a second record of one fact.
 */
export const contactProperty = pgTable(
  'contact_property',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contact.id, { onDelete: 'cascade' }),
    /** `restrict`: a property outlives every person and ad tied to it (#1). */
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'restrict' }),
    relation: contactPropertyRelationEnum('relation').notNull(),
    note: text('note'),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('contact_property_unique_idx').on(t.contactId, t.propertyId, t.relation),
    index('contact_property_property_idx').on(t.propertyId),
  ],
);

/**
 * What a buyer (or tenant) is looking for (ADR 0055): a budget, the least
 * bedrooms and bathrooms they will take, where and what kind of place. A
 * contact may hold several — a home and an investment are two briefs.
 *
 * Typed columns, never a JSON blob: a new listing is matched against these in
 * SQL (non-negotiable 4), so each bound is a column a WHERE can read. An empty
 * array or a null bound means "any". For `rent` the price bounds are per week,
 * the same rule as the public search's priceFrom / priceTo against rent_pw.
 */
export const buyerRequirement = pgTable(
  'buyer_requirement',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contact.id, { onDelete: 'cascade' }),
    channel: listingChannelEnum('channel').notNull().default('sale'),
    /** The agent's figures as typed — never computed or estimated (#4). */
    priceMin: numeric('price_min', { precision: 14, scale: 2 }),
    priceMax: numeric('price_max', { precision: 14, scale: 2 }),
    minBedrooms: integer('min_bedrooms'),
    minBathrooms: numeric('min_bathrooms', { precision: 3, scale: 1 }),
    /** Suburb names as written on `property.suburb`; matched case-insensitively. Empty = anywhere. */
    suburbs: text('suburbs').array().notNull().default(sql`'{}'::text[]`),
    /** Values of PROPERTY_TYPES (listing-schema.ts). Empty = any type. */
    propertyTypes: text('property_types').array().notNull().default(sql`'{}'::text[]`),
    /** Anything the columns cannot hold ("must have a pool"), in the agent's words. Never matched on. */
    note: text('note'),
    /** active | paused — a paused brief is kept but matched against nothing. */
    status: varchar('status', { length: 12 }).notNull().default('active'),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('buyer_requirement_contact_idx').on(t.contactId),
    /** The matcher's way in: an agency's active briefs. */
    index('buyer_requirement_agency_status_idx').on(t.agencyId, t.status),
  ],
);

/** Something an agent wrote down about a contact. */
export const note = pgTable(
  'note',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contact.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').references(() => user.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    /**
     * Private: only the agency's admins and the note's author see it — for
     * what should not reach every agent who meets this person through a lead
     * (money, a dispute). `note:read_private` in permissions.ts.
     */
    isPrivate: boolean('is_private').notNull().default(false),
    /**
     * Deleted by its author or an admin. Kept, never shown: a note somebody
     * relied on should not vanish without trace, and nothing here deletes rows.
     */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by').references(() => user.id, { onDelete: 'set null' }),
    /** Full-text of the note (ADR 0031). Generated; never written. */
    searchTsv: tsvector('search_tsv').generatedAlwaysAs(sql`to_tsvector('english', coalesce(body, ''))`),
    ...timestamps,
  },
  (t) => [
    index('note_agency_id_fk_idx').on(t.agencyId),
    index('note_contact_idx').on(t.contactId, desc(t.createdAt)), index('note_search_idx').using('gin', t.searchTsv)],
);

/**
 * Timeline entries that have no other home (ADR 0018).
 *
 * A contact's timeline is read as one UNION over `lead`, `mail_message`,
 * `note` and this table. Leads, emails and notes are NOT copied in here — they
 * already have rows. This holds what does not: a contact created or merged, a
 * role added, an assignment, a property linked; later appointments and skill
 * actions. Not the old `event` table: that has no agency, no contact and no
 * foreign key, so tenancy would be a convention and every read a scan.
 *
 * `kind` is text checked by zod (`activityKindSchema` in core), not an enum, so
 * a new kind is a code change rather than a migration.
 */
export const activity = pgTable(
  'activity',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contact.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 64 }).notNull(),
    actorType: activityActorTypeEnum('actor_type').notNull().default('user'),
    actorId: uuid('actor_id').references(() => user.id, { onDelete: 'set null' }),
    payload: jsonb('payload').notNull().default(sql`'{}'::jsonb`),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    index('activity_agency_id_fk_idx').on(t.agencyId),
    index('activity_contact_idx').on(t.contactId, desc(t.occurredAt))],
);

// ── Appointments (docs/adr/0019) ────────────────────────────────────────────

/**
 * `client`: with a contact (ADR 0019). `team`: an internal meeting between
 * members, with no contact (ADR 0038). A CHECK in 0044 ties the two together:
 * a client appointment has a contact, a team meeting never does.
 */
export const appointmentKindEnum = pgEnum('appointment_kind', ['client', 'team']);

export const appointmentTypeEnum = pgEnum('appointment_type', [
  'appraisal',
  'phone_call',
  'zoom',
  'inspection',
  'meeting',
]);

/**
 * `rescheduled` is still on: it is a scheduled appointment whose time was
 * moved, kept distinct so the list can say so. `completed` and `cancelled`
 * are finished, and carry the outcome note.
 */
export const appointmentStatusEnum = pgEnum('appointment_status', [
  'scheduled',
  'completed',
  'cancelled',
  'rescheduled',
]);

/** One extra person at an appointment besides the contact and the agent. */
export type AppointmentAttendee = { name: string; email: string | null };

/**
 * A booked time with a contact (ADR 0019): an appraisal, a call, an
 * inspection. The platform's own record — Google Calendar and Zoom, when they
 * are connected (Phase 3b), mirror it through the `external_*` and
 * `zoom_meeting_id` columns, which stay empty until then.
 *
 * Times are instants (UTC). `timezone` is the IANA zone the appointment was
 * booked in — what an invitation email prints the time in. The console always
 * shows each viewer their own browser's time.
 */
export const appointment = pgTable(
  'appointment',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    kind: appointmentKindEnum('kind').notNull().default('client'),
    /** The contact it is with. Null for a team meeting, and only then (CHECK in 0044). */
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'cascade' }),
    /** The address it is about, if any. `restrict`: a property outlives everything (#1). */
    propertyId: uuid('property_id').references(() => property.id, { onDelete: 'restrict' }),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    /** Whose appointment it is. They — and admins — may change it. */
    assignedAgentId: uuid('assigned_agent_id').references(() => user.id, { onDelete: 'set null' }),
    /** Flagged by an offboarding (ADR 0030 §5): its person left and it waits in the "Needs an owner" queue. */
    needsOwnerAt: timestamp('needs_owner_at', { withTimezone: true }),
    title: text('title').notNull(),
    type: appointmentTypeEnum('type').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    timezone: text('timezone').notNull(),
    status: appointmentStatusEnum('status').notNull().default('scheduled'),
    location: text('location'),
    meetingUrl: text('meeting_url'),
    /** Internal. Never put in an email to the contact. */
    notes: text('notes'),
    /** What happened — written when it is completed, cancelled or moved. */
    outcome: text('outcome'),
    attendees: jsonb('attendees').$type<AppointmentAttendee[]>().notNull().default(sql`'[]'::jsonb`),
    /** Minutes before the start to remind the agent. Stored now; sent by a later phase. */
    reminderMinutes: integer('reminder_minutes'),
    /** When an invitation email was sent to the contact, if one was. */
    invitationSentAt: timestamp('invitation_sent_at', { withTimezone: true }),
    /**
     * Google Calendar mirror (Phase 3b, migration 0027). Our row is the source
     * of truth; the event is a copy in the assigned agent's own calendar.
     */
    externalCalendarId: text('external_calendar_id'),
    externalCalendarProvider: varchar('external_calendar_provider', { length: 32 }),
    /** The connection the event was written with — set null if it is disconnected. */
    externalCalendarAccountId: uuid('external_calendar_account_id').references(() => integrationAccount.id, { onDelete: 'set null' }),
    /** The event's ETag after OUR last write or check — a different one means it was changed in Google. */
    externalCalendarEtag: text('external_calendar_etag'),
    /** pending | synced | failed | conflict | removed; null = not mirrored (no calendar connected). */
    calendarSyncState: varchar('calendar_sync_state', { length: 16 }),
    calendarSyncedAt: timestamp('calendar_synced_at', { withTimezone: true }),
    /** A sentence for the agent. Never a token or a provider body. */
    calendarSyncError: text('calendar_sync_error'),
    /** What Google shows when it differs from ours: { startsAt, endsAt, deleted, seenAt }. Flagged, never applied. */
    calendarConflict: jsonb('calendar_conflict').$type<CalendarConflict>(),
    /** When the read-back last looked at the event. */
    calendarCheckedAt: timestamp('calendar_checked_at', { withTimezone: true }),
    zoomMeetingId: text('zoom_meeting_id'),
    /** The host's connection (the agent's own Zoom, else the agency's) — needed to move or delete it. */
    zoomAccountId: uuid('zoom_account_id').references(() => integrationAccount.id, { onDelete: 'set null' }),
    /** pending | synced | failed | removed; null = not a Zoom meeting we created. */
    zoomSyncState: varchar('zoom_sync_state', { length: 16 }),
    zoomSyncedAt: timestamp('zoom_synced_at', { withTimezone: true }),
    zoomSyncError: text('zoom_sync_error'),
    /** A sync run holds this while it talks to Google / Zoom, so a double submit does not create twice. */
    syncClaimedAt: timestamp('sync_claimed_at', { withTimezone: true }),
    /**
     * The reminder tick claimed this appointment's reminder (ADR 0032 §4) —
     * set once, cleared by a reschedule so the new time is reminded too.
     */
    reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // One agent is never booked twice at once (ADR 0032 §3): an EXCLUDE
    // constraint on (assigned_agent_id, tstzrange(starts_at, ends_at)) for
    // active rows — hand-written in 0039, not expressible here.
    index('appointment_agency_starts_idx').on(t.agencyId, t.startsAt),
    index('appointment_contact_starts_idx').on(t.contactId, t.startsAt),
    index('appointment_agent_starts_idx').on(t.assignedAgentId, t.startsAt),
    // The cron's read-back and retry sweep: only mirrored rows.
    index('appointment_calendar_sync_idx')
      .on(t.calendarSyncState, t.startsAt)
      .where(sql`calendar_sync_state is not null`),
  ],
);

/**
 * The colleagues on a team meeting (ADR 0038), besides its host
 * (`appointment.assigned_agent_id`). They see it, are told about it and are
 * reminded of it; they may decline, nothing else. Server-only like every
 * table here (RLS on, no browser grants — ADR 0017).
 */
export const appointmentParticipant = pgTable(
  'appointment_participant',
  {
    appointmentId: uuid('appointment_id')
      .notNull()
      .references(() => appointment.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    /** "I can't make it." Still on the list, so the host sees who declined; no reminders after it. */
    declinedAt: timestamp('declined_at', { withTimezone: true }),
  },
  (t) => [
    index('appointment_participant_agency_id_fk_idx').on(t.agencyId),
    primaryKey({ columns: [t.appointmentId, t.userId] }),
    index('appointment_participant_user_idx').on(t.userId, t.appointmentId),
  ],
);

export type CalendarConflict = { startsAt: string | null; endsAt: string | null; deleted: boolean; seenAt: string };

/**
 * Something a member should see in the console bell (ADR 0032 §4) — today only
 * "your meeting starts soon". Server-only (RLS on, no grants, ADR 0017); a
 * member reads only their own rows. `dedupeKey` makes the tick idempotent: the
 * same reminder for the same start time is written once, however many ticks
 * see it.
 */
export const notification = pgTable(
  'notification',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 32 }).notNull(),
    appointmentId: uuid('appointment_id').references(() => appointment.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body'),
    /** A console path (no host) — the surface decides the host. */
    href: text('href'),
    /** A link that opens outside the console, e.g. the Zoom join link. */
    joinUrl: text('join_url'),
    dedupeKey: text('dedupe_key').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notification_agency_id_fk_idx').on(t.agencyId),
    uniqueIndex('notification_user_dedupe_key').on(t.userId, t.dedupeKey),
    index('notification_user_created_idx').on(t.userId, t.createdAt),
  ],
);

// ── Integrations (docs/adr/0020) ────────────────────────────────────────────

export const integrationProviderEnum = pgEnum('integration_provider', [
  'google_calendar',
  'zoom',
  'google_sheets',
  'google_reviews',
  'gmail',
  // ADR 0076: Microsoft's, beside Google's.
  'outlook_mail',
  'outlook_calendar',
  // ADR 0115: Facebook Pages (ADR 0118: a person's or the agency's; Instagram is its own login now).
  'meta_pages',
  // ADR 0117: a person's own LinkedIn profile, and a TikTok account (a person's or the agency's).
  'linkedin',
  'tiktok',
  // ADR 0118: Instagram's own login (a professional account, no Facebook Page), and LinkedIn Company Pages (the agency's).
  'instagram',
  'linkedin_org',
]);
export const integrationOwnerTypeEnum = pgEnum('integration_owner_type', ['user', 'agency']);
/** No row means "not connected". */
export const integrationStatusEnum = pgEnum('integration_status', [
  'connected',
  'expired',
  'error',
  'permission_missing',
]);

/**
 * One connected account (ADR 0020): a person's Google Calendar, the agency's
 * Zoom. Server-only — RLS on, no grants (ADR 0017) — and the token columns are
 * ciphertext (`integrations/crypto.ts`, AES-256-GCM, key from the environment,
 * bound to this row and column). Nothing that feeds a screen selects them.
 */
export const integrationAccount = pgTable(
  'integration_account',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    provider: integrationProviderEnum('provider').notNull(),
    ownerType: integrationOwnerTypeEnum('owner_type').notNull(),
    /** The user's id for `user`, the agency's id for `agency`. */
    ownerId: uuid('owner_id').notNull(),
    /** What the provider says the account is — usually its email. */
    externalAccountLabel: text('external_account_label'),
    /**
     * The provider's own id for the account (Zoom: the user id). Zoom's
     * deauthorization notice names only this, so it is how that notice finds
     * the rows to delete (ADR 0037). Null for rows connected before it existed.
     */
    externalAccountId: text('external_account_id'),
    grantedScopes: text('granted_scopes').array().notNull().default(sql`'{}'::text[]`),
    status: integrationStatusEnum('status').notNull(),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    /** Why it is in `error`. Never contains a token. */
    lastError: text('last_error'),
    accessTokenEnc: text('access_token_enc'),
    refreshTokenEnc: text('refresh_token_enc'),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    connectedBy: uuid('connected_by').references(() => user.id, { onDelete: 'set null' }),
    /**
     * An agency-level account whose connecting person has left (ADR 0030 §5.4,
     * decided Q8): it keeps working, flagged for an admin to reconnect with an
     * account the agency controls. Cleared by reconnecting.
     */
    connectorLeftAt: timestamp('connector_left_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('integration_account_owner_idx').on(t.provider, t.ownerType, t.ownerId),
    index('integration_account_agency_idx').on(t.agencyId),
    index('integration_account_external_idx').on(t.provider, t.externalAccountId),
  ],
);

/**
 * `interval` is a different kind of thing from the other two, and the
 * difference is daylight saving.
 *
 * "Every day at 8 PM" is a statement about a wall clock: it must stay at
 * 8 PM when the clock moves, so it is resolved against a timezone. "Every
 * two hours" is a statement about elapsed time and has no opinion about
 * what the clock reads — on the morning the clock goes forward, there is
 * simply one fewer gap. Trying to express one as the other is how a
 * scheduler ends up firing twice at 2 AM once a year.
 */
/** `once` (ADR 0080, C8 Tasks): runs at its time, then becomes `done`. Alerts never use it. */
export const scheduleCadenceEnum = pgEnum('schedule_cadence', ['daily', 'weekly', 'interval', 'once']);

/**
 * `failing` is not a kind of `paused`.
 *
 * Paused is a decision somebody made — they unsubscribed, or switched it off.
 * Failing is the system giving up after three consecutive errors. They look
 * the same on a list and they mean opposite things: one needs nothing, the
 * other needs someone to look. Folding them together is how a broken alert
 * becomes a silent one.
 */
/** `done`: a one-off task that has run (C8). Never claimed again; its report stays. */
export const scheduleStatusEnum = pgEnum('schedule_status', ['active', 'paused', 'failing', 'done']);

/**
 * IANA zone names, never a UTC offset.
 *
 * "8 PM in Melbourne" is +11 for part of the year and +10 for the rest, so a
 * stored offset is wrong for about five months a year. An enum rather than
 * text because a typo here does not produce a bad filter — it produces an
 * alert that never fires and never says why.
 */
export const auTimezoneEnum = pgEnum('au_timezone', [
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Brisbane',
  'Australia/Adelaide',
  'Australia/Perth',
  'Australia/Hobart',
  'Australia/Darwin',
  'Australia/Broken_Hill',
  'Australia/Lord_Howe',
  'Australia/Eucla',
]);

export const scheduleRunStatusEnum = pgEnum('schedule_run_status', [
  'running',
  'delivered',
  'empty',
  'failed',
]);

/** Per-channel delivery outcome. `skipped` is a budget or configuration refusal. */
export const deliveryStatusEnum = pgEnum('delivery_status', [
  'pending',
  'sent',
  'failed',
  'skipped',
]);

/** Who wrote the summary. `template` means the model was refused or rejected. */
export const summarySourceEnum = pgEnum('summary_source', ['model', 'template', 'none']);

/**
 * A saved search that runs on a clock.
 *
 * Replaces `saved_search`, which was written in migration 0000 and never read
 * or written by anything. It had no prompt column, no cursor, no timezone, and
 * a free-text `frequency` — a shape guessed before the feature existed.
 *
 * `query` is frozen when the schedule is saved and `prompt` is kept beside it:
 * see docs/adr/0010. The prompt is for showing back and for a
 * re-interpretation the person explicitly asks for. Nothing in the run path
 * reads it.
 */
export const searchSchedule = pgTable(
  'search_schedule',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** The sentence, verbatim. Never re-interpreted without being asked. */
    prompt: text('prompt').notNull(),
    /** A PublicSearchQuery. Parsed with publicSearchQuerySchema on every read. */
    query: jsonb('query').notNull(),
    /**
     * Which prompt version resolved it, for the same reason `ai_run` records
     * the model id it sent: "why does this search look like that" has to stay
     * answerable after the prompt has moved on.
     */
    promptVersion: varchar('prompt_version', { length: 64 }).notNull(),
    cadence: scheduleCadenceEnum('cadence').notNull().default('daily'),
    /** Local wall-clock minutes past midnight. 1200 is 8 PM, and stays 8 PM. */
    sendAtMinute: integer('send_at_minute').notNull(),
    /** 0 = Sunday. Null unless cadence is weekly. */
    sendOnWeekday: integer('send_on_weekday'),
    /**
     * Elapsed minutes between runs. Null unless cadence is `interval`.
     *
     * Floored at 60 in the contract: the tick runs every 15 minutes, so
     * anything finer is a promise the scheduler cannot keep, and a person
     * who asks for "every five minutes" wants a notification product rather
     * than a digest.
     */
    intervalMinutes: integer('interval_minutes'),
    timezone: auTimezoneEnum('timezone').notNull(),
    /**
     * The absolute instant, derived from the four columns above by
     * `nextRunFor`. Stored so the due scan is an index range rather than ten
     * timezone conversions per row, and recomputed on every claim so a tzdata
     * update heals itself on the next tick instead of needing a backfill.
     */
    nextRunAt: timestamp('next_run_at', { withTimezone: true }).notNull(),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    status: scheduleStatusEnum('status').notNull().default('active'),
    /** Reset to 0 by any successful run. Three in a row moves status to failing. */
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    /**
     * When the person unsubscribed, and null otherwise.
     *
     * Deliberately separate from `status = 'paused'`. The Spam Act wants an
     * unsubscribe to be a recorded, dated fact, and "they paused it" is not
     * the same defence as "they asked us to stop, at this time".
     */
    unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
    /**
     * ADR 0080, C8 decision 5: `alert` (Smart Alerts — the search's new homes) or `task` (Tasks — a report of the
     * `sections` chosen from the fixed list, every figure from SQL). One runner, one clock; each kind is claimed only
     * while its own skill is on.
     */
    kind: varchar('kind', { length: 8 }).notNull().default('alert'),
    sections: jsonb('sections').notNull().default(sql`'[]'::jsonb`),
    /** A task run with nothing new is kept on its page but not emailed (C8 decision 7). */
    skipEmpty: boolean('skip_empty').notNull().default(true),
    /** The agent whose chat set it up (ADR 0122); null is New search or Scheduled tasks. */
    agentKey: varchar('agent_key', { length: 40 }),
    /** The chat it was set up in, for "Open chat". It outlives the chat. */
    threadId: uuid('thread_id').references((): AnyPgColumn => chatThread.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    /**
     * Partial, on purpose. The due scan only ever wants active rows, and a
     * paused schedule frozen at a next_run_at in the past would otherwise sit
     * at the front of every index scan forever. The predicate is written by
     * hand in the migration — see the note there.
     */
    index('search_schedule_due_idx').on(t.nextRunAt),
    index('search_schedule_user_idx').on(t.userId, t.createdAt),
    index('search_schedule_thread_idx').on(t.threadId).where(sql`${t.threadId} is not null`),
  ],
);

/**
 * One execution of one schedule, and the record of what was sent.
 *
 * The listings are SNAPSHOTTED rather than re-read. A run is the record of
 * what was true at 8 PM; opening /alerts three days later and seeing a
 * different set — or watching a withdrawn listing vanish out of it — would
 * leave no way to answer "why was I emailed this". Same reasoning as storing
 * `price_display` beside the numeric columns.
 *
 * This table IS the in-app delivery. /alerts and the chat card read it
 * directly, which is why there is no in-app delivery status beside
 * `email_status`: a column saying 'sent' next to a row that exists would be a
 * second copy of one fact. `seen_at` is the only thing the in-app channel can
 * report that the row's existence does not already say.
 */
export const scheduleRun = pgTable(
  'schedule_run',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scheduleId: uuid('schedule_id')
      .notNull()
      .references(() => searchSchedule.id, { onDelete: 'cascade' }),
    /**
     * Denormalised from the schedule, deliberately.
     *
     * /alerts, the chat card and the RLS policy all ask "is this mine", and a
     * policy that has to join to answer is a policy nobody can read. Set once,
     * from the schedule row, inside the claim.
     */
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /**
     * The slot this run belongs to — the `next_run_at` that was claimed.
     *
     * With the unique index below this is the real idempotency key, and it is
     * the one that holds where a row lock cannot: two overlapping ticks, a
     * manual re-run, a cron platform that fires twice, and a retry after a
     * deploy all collide here rather than sending two emails.
     */
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    status: scheduleRunStatusEnum('status').notNull().default('running'),
    /** The query AS RUN. The schedule's may be re-frozen later; this may not. */
    query: jsonb('query').notNull(),
    matched: integer('matched'),
    /** New since the previous run, by set difference on listing id. From SQL. */
    newCount: integer('new_count'),
    /** PublicListingSummary[], capped. Dates revive at the read boundary. */
    listings: jsonb('listings').notNull().default(sql`'[]'::jsonb`),
    listingIds: uuid('listing_ids').array(),
    summary: text('summary'),
    summarySource: summarySourceEnum('summary_source').notNull().default('none'),
    emailStatus: deliveryStatusEnum('email_status').notNull().default('pending'),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    emailError: text('email_error'),
    /** When the person opened it in the app. Null until they do. */
    seenAt: timestamp('seen_at', { withTimezone: true }),
    /** A task's report (C8): its sections as rendered from SQL. Null for an alert. */
    report: jsonb('report'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('schedule_run_slot_idx').on(t.scheduleId, t.scheduledFor),
    index('schedule_run_user_idx').on(t.userId, t.createdAt),
  ],
);

export const chatRoleEnum = pgEnum('chat_role', ['user', 'assistant']);

/**
 * One saved conversation with the property guide.
 *
 * Owned by an account (`user_id`) or, signed out, by the browser's visitor
 * cookie (`visitor_id`, ADR 0112): a visitor's thread has `user_id` null until
 * they sign in on that browser, when it becomes theirs.
 */
export const chatThread = pgTable(
  'chat_thread',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
    /** The signed-out visitor who started it (ADR 0112); kept after they sign in, for the admin's visitor counts. */
    visitorId: uuid('visitor_id').references(() => siteVisitor.id, { onDelete: 'set null' }),
    /** The agent it was opened with (a consumer skill key, ADR 0120); null is the guide itself. Set once, with the thread. */
    agentKey: varchar('agent_key', { length: 40 }),
    /** The scheduled task it is about, for that task's Library. The chat outlives the task. */
    scheduleId: uuid('schedule_id').references(() => searchSchedule.id, { onDelete: 'set null' }),
    /** Derived from the first message, until its owner renames it. */
    title: text('title').notNull(),
    /**
     * Sorted on, so it is stored rather than derived from a join to the last
     * message — a thread list is one statement, not one per row.
     */
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    index('chat_thread_user_idx').on(t.userId, t.lastMessageAt),
    index('chat_thread_visitor_idx').on(t.visitorId, t.lastMessageAt).where(sql`${t.visitorId} is not null`),
    index('chat_thread_schedule_idx').on(t.scheduleId).where(sql`${t.scheduleId} is not null`),
  ],
);

/**
 * One turn, stored in exactly the shape the client is already allowed to send.
 *
 * This is the load-bearing constraint and the reason storing a transcript is
 * safe at all. `chatRequestSchema` deliberately gives a client no way to
 * send a tool result, because a tool result is the only source of a price
 * (#4) — so a stored assistant turn holds `text` and `searches` citations
 * and NOTHING ELSE that goes back to the model. Replaying one is byte-for-
 * byte what the browser already posts today, so persistence opens no new
 * trust surface.
 *
 * `resultsFrame` is the exception and it is display-only: it redraws the
 * listing chips under an answer when a thread is reopened. It is never put
 * in a request, and `loadThreadForModel` in packages/core does not read it.
 */
export const chatMessage = pgTable(
  'chat_message',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => chatThread.id, { onDelete: 'cascade' }),
    /** Denormalised so the RLS policy is readable without a join. Null while the thread is a visitor's (ADR 0112). */
    userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
    role: chatRoleEnum('role').notNull(),
    text: text('text').notNull(),
    /** The citation shape chatRequestSchema accepts: query, matched, shown. */
    searches: jsonb('searches'),
    /** DISPLAY ONLY. Never sent to the model. See the note above. */
    resultsFrame: jsonb('results_frame'),
    /**
     * DISPLAY ONLY, like `resultsFrame`: the `recent_sales` frame, so a
     * reopened thread redraws its sold cards, map and "View all sold" link
     * instead of an empty panel under an answer that points at it.
     */
    salesFrame: jsonb('sales_frame'),
    /** The `/search?…` this turn produced, if any. */
    deepLink: text('deep_link'),
    /** DISPLAY ONLY: the buttons under this answer, `{ href, label }[]`, built by the server (ADR 0122). */
    pageLinks: jsonb('page_links'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chat_message_thread_idx').on(t.threadId, t.createdAt)],
);

export const shortlist = pgTable(
  'shortlist',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listing.id, { onDelete: 'cascade' }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('shortlist_listing_id_fk_idx').on(t.listingId),
    primaryKey({ columns: [t.userId, t.listingId] })],
);

/**
 * A buyer's switch for one consumer skill (ADR 0080). Stored only where it differs from the skill's
 * default in `packages/core/src/consumer-skills/catalog.ts`: no row = the default. Owned by a person,
 * never an agency (ADR 0011) — which is why it is not `skill_switch`, whose agency is NOT NULL.
 */
export const consumerSkillSwitch = pgTable(
  'consumer_skill_switch',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    skillKey: varchar('skill_key', { length: 40 }).notNull(),
    enabled: boolean('enabled').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.skillKey] })],
);

/**
 * A buyer's favourite agents (2026-12-14): the heart on an agent's card. A row is a favourite; un-hearting deletes it.
 * Kept apart from `consumer_skill_switch`, whose row means "changed from the default" — a favourite changes nothing.
 */
export const consumerSkillFavourite = pgTable(
  'consumer_skill_favourite',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    skillKey: varchar('skill_key', { length: 40 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.skillKey] })],
);

/**
 * An address a buyer follows (ADR 0080, C4 Property Monitor) — the address, never one ad (decision 2). `seen_*` is
 * the state last reported to them, so the next check reports only what changed; `checked_at` bounds which price
 * changes are new. Owned by a person, never an agency (ADR 0011; decision 7).
 */
export const propertyWatch = pgTable(
  'property_watch',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'cascade' }),
    /** IANA, from the buyer's browser: the daily email goes at 8 am here (decision 4). */
    timeZone: varchar('time_zone', { length: 64 }).notNull().default('Australia/Sydney'),
    seenListingId: uuid('seen_listing_id').references(() => listing.id, { onDelete: 'set null' }),
    /** `none`, `for_sale`, `for_rent`, `under_offer`, `sold`, `leased`, `not_advertised`. */
    seenStatus: varchar('seen_status', { length: 16 }).notNull().default('none'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('property_watch_property_id_fk_idx').on(t.propertyId),
    primaryKey({ columns: [t.userId, t.propertyId] }), index('property_watch_checked_idx').on(t.checkedAt)],
);

/** What happened at a watched address, as the buyer reads it: the Watching page's history and the daily email's lines. */
export const propertyWatchEvent = pgTable(
  'property_watch_event',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    /** `listed`, `price_changed`, `under_offer`, `sold`, `leased`, `not_advertised`. */
    kind: varchar('kind', { length: 24 }).notNull(),
    /** The line itself, every figure in it from SQL. */
    text: text('text').notNull(),
    happenedAt: timestamp('happened_at', { withTimezone: true }).notNull(),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('property_watch_event_property_id_fk_idx').on(t.propertyId),
    index('property_watch_event_user_idx').on(t.userId, t.emailedAt), index('property_watch_event_property_idx').on(t.userId, t.propertyId, t.happenedAt)],
);

/**
 * Personal Property AI's state for one buyer (ADR 0080, C4 decision 5). The profile itself is never stored: it is
 * counted on read from the buyer's own actions (saved searches, chat filters, shortlist, watches). This row holds
 * only what the buyer did TO it — "Forget everything" (`forgotten_at`: nothing before it is learnt again) and their
 * own edits (`overrides`: a field set by them, or null = removed by them). Fixed fields only: nothing about the
 * person. Owned by a person, never an agency (ADR 0011).
 */
export const buyerProfile = pgTable('buyer_profile', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  forgottenAt: timestamp('forgotten_at', { withTimezone: true }),
  overrides: jsonb('overrides').notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * ABS Census 2021 housing figures per suburb (ADR 0080, C5 decision 3): public reference data, loaded from
 * `packages/db/data/census/abs-census-2021-sal.csv` (built from the ABS DataPack by the script beside it). Counts
 * only — every share shown is computed from them in code (#4). Housing figures only: no income, age, ancestry or
 * religion. Nobody's own data, so it belongs to no agency and no person.
 */
export const suburbCensus = pgTable(
  'suburb_census',
  {
    salCode: varchar('sal_code', { length: 12 }).primaryKey(),
    censusYear: integer('census_year').notNull().default(2021),
    name: text('name').notNull(),
    /** lower(name): what a suburb is looked up by, with `state`. */
    nameKey: text('name_key').notNull(),
    state: varchar('state', { length: 8 }).notNull(),
    population: integer('population'),
    dwellings: integer('dwellings'),
    separateHouses: integer('separate_houses'),
    semiDetached: integer('semi_detached'),
    flats: integer('flats'),
    ownedOutright: integer('owned_outright'),
    ownedMortgage: integer('owned_mortgage'),
    rented: integer('rented'),
    tenureTotal: integer('tenure_total'),
    medianRentWeekly: integer('median_rent_weekly'),
    medianMortgageMonthly: integer('median_mortgage_monthly'),
    avgHouseholdSize: numeric('avg_household_size', { precision: 4, scale: 2 }),
  },
  (t) => [uniqueIndex('suburb_census_state_name_idx').on(t.state, t.nameKey)],
);

/**
 * A state's planning zones, for the states that publish them only as a download (ADR 0080, C9 decision 4): today South
 * Australia's Planning and Design Code zones (CC BY), loaded by `pnpm --filter @repo/db db:zones`. Public reference data
 * — nobody's own, so no agency or person owns a row. VIC and NSW are asked live and never stored here.
 *
 * The polygon is `geom geometry(MultiPolygon, 4326)`, added by the migration and deliberately absent from this schema,
 * as `property.geom` is: Drizzle has no geometry type, and the zone lookup reads it through raw SQL (ST_Covers).
 */
export const planningZone = pgTable(
  'planning_zone',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    state: varchar('state', { length: 8 }).notNull(),
    /** Which loader wrote it: 'sa_pdcode'. A reload replaces every row of its source in one transaction. */
    source: varchar('source', { length: 24 }).notNull(),
    /** The publisher's own feature id, so a row can be traced back to the file. */
    sourceRef: varchar('source_ref', { length: 64 }).notNull(),
    /** The zone's code and name as the state publishes them — "GN", "General Neighbourhood". */
    zoneCode: varchar('zone_code', { length: 24 }).notNull(),
    zoneName: text('zone_name').notNull(),
    /** The date the publisher's file was made (its own date, not ours): what "data dated" shows. */
    publishedOn: date('published_on', { mode: 'string' }).notNull(),
    loadedAt: timestamp('loaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('planning_zone_source_idx').on(t.source)],
);

/**
 * ADR 0149: house outlines for the site plan — Microsoft's Global ML Building Footprints (ODbL), only those within
 * ~100 m of a property's map point, loaded by `db:footprints`. Public reference data. The polygon (`geom`, with its
 * GiST index) is added by hand in the migration: Drizzle has no geometry type.
 */
export const buildingFootprint = pgTable(
  'building_footprint',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    source: varchar('source', { length: 24 }).notNull(),
    /** sha1 of the outline as published, so a re-run never stores one building twice. */
    key: varchar('key', { length: 40 }).notNull(),
    loadedAt: timestamp('loaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('building_footprint_key_idx').on(t.key)],
);

/** ADR 0149: the map point `db:footprints` last looked around, per property; a moved pin is looked at again. */
export const footprintCheck = pgTable('footprint_check', {
  propertyId: uuid('property_id')
    .primaryKey()
    .references(() => property.id, { onDelete: 'cascade' }),
  latitude: numeric('latitude', { precision: 9, scale: 6 }).notNull(),
  longitude: numeric('longitude', { precision: 9, scale: 6 }).notNull(),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Inspection Assistant (ADR 0080, C6 decisions 6–8): a buyer's own notebook for one home — the fixed checklist's
 * marks, their notes, their photos. The owner's only: no agency, agent or platform admin reads it, or learns it
 * exists, and nothing here feeds leads, the customer profile or the Personal Property AI. One per buyer per listing.
 */
export const inspectionNote = pgTable(
  'inspection_note',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listing.id, { onDelete: 'cascade' }),
    /** Checklist item key → { mark: fine | issue | unchecked, note? }. Shape by zod in packages/core/src/inspections. */
    checks: jsonb('checks').notNull().default({}),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [
    index('inspection_note_listing_id_fk_idx').on(t.listingId),
    uniqueIndex('inspection_note_user_listing_idx').on(t.userId, t.listingId), index('inspection_note_user_idx').on(t.userId, t.updatedAt)],
);

/**
 * A photo in an inspection notebook (C6 decision 8): the bytes in the PRIVATE `inspection-photos` bucket under
 * `storage_key`, location metadata removed before they were stored, read only through a short signed link after the
 * owner check. Never shown to a model.
 */
export const inspectionPhoto = pgTable(
  'inspection_photo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    noteId: uuid('note_id')
      .notNull()
      .references(() => inspectionNote.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storageKey: varchar('storage_key', { length: 300 }).notNull(),
    contentType: varchar('content_type', { length: 32 }).notNull(),
    bytes: integer('bytes').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('inspection_photo_key_idx').on(t.storageKey), index('inspection_photo_note_idx').on(t.noteId, t.createdAt)],
);

/**
 * Discovery AI's "Not for me" (ADR 0080, C7 decision 4): an ADDRESS a buyer asked not to be suggested again, so a
 * relisted home stays hidden. It only hides — it teaches the profile nothing — and "Forget everything" clears it.
 * The owner's only (ADR 0011).
 */
export const discoveryHidden = pgTable(
  'discovery_hidden',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.propertyId] })],
);

/**
 * Automation (ADR 0080, C8 decisions 8–10): when something happens to a home the buyer follows, do what they asked.
 * `trigger`, `scope` and `action` come from fixed lists in packages/core/src/automation; the action never reaches an
 * agency — it tells the buyer, or changes their own shortlist. `checked_at` bounds what is new. The owner's only.
 */
export const buyerAutomation = pgTable(
  'buyer_automation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    trigger: varchar('trigger', { length: 24 }).notNull(),
    /** `shortlist`, `watched` or `both`; `search` for a new match on `search_id`. */
    scope: varchar('scope', { length: 12 }).notNull(),
    searchId: uuid('search_id').references(() => searchSchedule.id, { onDelete: 'cascade' }),
    /** `tell`, `shortlist_add` or `shortlist_remove` — every one also tells the buyer. */
    action: varchar('action', { length: 24 }).notNull(),
    /** `daily` (8 am) or `instant` (hourly, held 9 pm–7 am). */
    delivery: varchar('delivery', { length: 12 }).notNull().default('daily'),
    timeZone: varchar('time_zone', { length: 64 }).notNull().default('Australia/Sydney'),
    /** `active` or `paused`. */
    status: varchar('status', { length: 12 }).notNull().default('active'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
    /** As on `search_schedule` (ADR 0122). */
    agentKey: varchar('agent_key', { length: 40 }),
    /** The chat it was set up in, for "Open chat". It outlives the chat. */
    threadId: uuid('thread_id').references((): AnyPgColumn => chatThread.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('buyer_automation_user_idx').on(t.userId, t.createdAt), index('buyer_automation_due_idx').on(t.status, t.checkedAt), index('buyer_automation_thread_idx').on(t.threadId).where(sql`${t.threadId} is not null`)],
);

/** What an automation did, once per thing that happened (`dedupe_key`), with what Undo needs. The owner's only. */
export const automationEvent = pgTable(
  'automation_event',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    automationId: uuid('automation_id')
      .notNull()
      .references(() => buyerAutomation.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    propertyId: uuid('property_id').references(() => property.id, { onDelete: 'cascade' }),
    dedupeKey: varchar('dedupe_key', { length: 120 }).notNull(),
    /** The line itself, every figure in it from SQL. */
    text: text('text').notNull(),
    /** `added`, `removed`, or null when it only told the buyer. */
    actionTaken: varchar('action_taken', { length: 12 }),
    /** What Undo restores (a removed shortlist row's note). */
    undo: jsonb('undo'),
    undoneAt: timestamp('undone_at', { withTimezone: true }),
    happenedAt: timestamp('happened_at', { withTimezone: true }).notNull(),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('automation_event_dedupe_idx').on(t.automationId, t.dedupeKey), index('automation_event_user_idx').on(t.userId, t.emailedAt), index('automation_event_log_idx').on(t.userId, t.createdAt)],
);

/**
 * Agent AI (ADR 0080, C8 decisions 1–4): a message the buyer SENT after the guide drafted it — for the 5-a-day limit
 * and the "Drafted with the guide" note on their own copy. The agency's copy carries no such mark. The owner's only.
 */
export const guideMessage = pgTable(
  'guide_message',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => lead.id, { onDelete: 'set null' }),
    threadId: uuid('thread_id').references(() => mailThread.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('guide_message_user_idx').on(t.userId, t.createdAt)],
);

export const event = pgTable('event', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: varchar('type', { length: 128 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: uuid('entity_id').notNull(),
  actorId: uuid('actor_id').references(() => user.id, { onDelete: 'set null' }),
  payload: jsonb('payload'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiRun = pgTable('ai_run', {
  id: uuid('id').primaryKey().default(sql`uuid_v7()`),
  feature: varchar('feature', { length: 128 }).notNull(),
  model: varchar('model', { length: 128 }).notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  costUsd: numeric('cost_usd', { precision: 12, scale: 6 }),
  latencyMs: integer('latency_ms'),
  entityId: uuid('entity_id'),
  /**
   * Whose call this was, when there is a whose.
   *
   * Nullable, because the consumer chat is anonymous and always will be —
   * this is null for every `/chat` turn. It exists for the scheduler's spend
   * budget, which has to answer "how much has this account cost today" and
   * had no way to: `entity_id` correlates the several API requests that make
   * up one turn, which is a different question.
   *
   * `set null` on delete rather than cascade: the cost history of a closed
   * account is still the platform's own accounting, and keeping it without
   * the id keeps the total right without identifying anybody (APP 11).
   */
  userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
  /**
   * The agency the call was made for, when there is one (ADR 0025): the
   * assistant's per-agency daily cap sums on it. Null for the anonymous chat
   * and for every row written before migration 0028. `set null` for the same
   * reason as `user_id`.
   */
  agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'set null' }),
  promptVersion: varchar('prompt_version', { length: 64 }),
  /** The console chat this request came from (ADR 0088). `feature` stays 'assistant', so the budgets still sum it. Null elsewhere. */
  chatScope: varchar('chat_scope', { length: 32 }),
  cacheReadTokens: integer('cache_read_tokens'),
  cacheWriteTokens: integer('cache_write_tokens'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** ADR 0092: when this run's cost was taken from the agency's credit grants (null: not yet, or no billing). */
  creditSettledAt: timestamp('credit_settled_at', { withTimezone: true }),
});

/**
 * AI credits an agency may spend (ADR 0092, PLATFORM-PLAN 2.3). A credit is US$0.01 of model cost. `plan` grants
 * are the monthly allowance (valid for the billing period), `topup` grants last 12 months, `admin` grants are the
 * platform's. `used` grows as runs are settled: the allowance first, then the grant that expires soonest.
 */
export const aiCreditGrant = pgTable(
  'ai_credit_grant',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    credits: integer('credits').notNull(),
    used: numeric('used', { precision: 14, scale: 4 }).notNull().default('0'),
    source: varchar('source', { length: 8 }).notNull(),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** The Stripe invoice or payment that paid for it: a grant is made once per payment. */
    stripeRef: text('stripe_ref').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ai_credit_grant_agency_idx').on(t.agencyId, t.expiresAt)],
);

/** A reservation taken under the agency's lock before a model call (ADR 0092); it lapses at `expires_at`. */
export const aiCreditHold = pgTable(
  'ai_credit_hold',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    credits: integer('credits').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('ai_credit_hold_agency_idx').on(t.agencyId, t.expiresAt)],
);

/** Every Stripe event, stored once by its id before it is handled (ADR 0092). */
export const stripeEvent = pgTable('stripe_event', {
  id: text('id').primaryKey(),
  type: varchar('type', { length: 64 }).notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});


// ── Skills (docs/adr/0021) ──────────────────────────────────────────────────

/** The code a skill runs. Editing a skill's Markdown never changes this. */
export const skillHandlerEnum = pgEnum('skill_handler', ['morning_brief', 'important_emails', 'template_email']);
/** Which model tier a skill asks for — mapped to a model id in packages/ai. */
export const skillModelTierEnum = pgEnum('skill_model_tier', ['summary', 'agent', 'hard']);
export const skillRunStatusEnum = pgEnum('skill_run_status', ['running', 'succeeded', 'failed', 'skipped']);
export const skillRunTriggerEnum = pgEnum('skill_run_trigger', ['schedule', 'manual']);

/**
 * A library skill: a prompt (Markdown with front-matter) over a fixed handler.
 * `agency_id` null = the platform's own library; set = that agency's, curated
 * by its admins. `requires` is parsed from the front-matter on save.
 */
export const skill = pgTable(
  'skill',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'cascade' }),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: text('name').notNull(),
    description: text('description').notNull(),
    handler: skillHandlerEnum('handler').notNull(),
    bodyMd: text('body_md').notNull(),
    requires: text('requires').array().notNull().default(sql`'{}'::text[]`),
    modelTier: skillModelTierEnum('model_tier').notNull().default('summary'),
    defaultCadence: scheduleCadenceEnum('default_cadence').notNull().default('daily'),
    defaultSendAtMinute: integer('default_send_at_minute').notNull().default(420),
    defaultSendOnWeekday: integer('default_send_on_weekday'),
    defaultIntervalMinutes: integer('default_interval_minutes'),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('skill_agency_id_fk_idx').on(t.agencyId),
    uniqueIndex('skill_scope_slug_idx').on(sql`coalesce(${t.agencyId}, '00000000-0000-0000-0000-000000000000'::uuid)`, t.slug),
  ],
);

/**
 * One agent's copy of a skill: their own words, their own schedule. Only they
 * manage it (`agent_skill:manage`). Off until they switch it on; a skill whose
 * `requires` are not connected cannot be switched on.
 */
export const agentSkill = pgTable(
  'agent_skill',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skill.id, { onDelete: 'restrict' }),
    bodyMd: text('body_md').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    /** Also email the result to the agent themselves. */
    emailMe: boolean('email_me').notNull().default(false),
    cadence: scheduleCadenceEnum('cadence').notNull().default('daily'),
    sendAtMinute: integer('send_at_minute').notNull().default(420),
    sendOnWeekday: integer('send_on_weekday'),
    intervalMinutes: integer('interval_minutes'),
    /** IANA zone, validated in core. Where "7 AM" is. */
    timezone: text('timezone').notNull(),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    /** Three in a row and the scheduler stops claiming it; a good run resets it. */
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    /** Removed from the agent's list. Runs are kept. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('agent_skill_agency_id_fk_idx').on(t.agencyId),
    uniqueIndex('agent_skill_user_skill_idx').on(t.userId, t.skillId).where(sql`archived_at is null`),
    index('agent_skill_due_idx').on(t.nextRunAt).where(sql`enabled and archived_at is null`),
  ],
);

/** One execution of an agent's skill. Cost: `ai_run` rows whose entity_id is this id. */
export const skillRun = pgTable(
  'skill_run',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentSkillId: uuid('agent_skill_id')
      .notNull()
      .references(() => agentSkill.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    trigger: skillRunTriggerEnum('trigger').notNull(),
    /** The slot. With the unique index, what makes a double-fired tick harmless. */
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    status: skillRunStatusEnum('status').notNull().default('running'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** The assistant's text, already checked (citations, no invented numbers). */
    summary: text('summary'),
    summarySource: summarySourceEnum('summary_source').notNull().default('none'),
    /** What the handler read, as SQL rendered it — lists, times, record ids. */
    result: jsonb('result'),
    error: text('error'),
    itemsProcessed: integer('items_processed').notNull().default(0),
    model: text('model'),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('skill_run_slot_idx').on(t.agentSkillId, t.scheduledFor),
    index('skill_run_user_idx').on(t.userId, desc(t.createdAt)),
    index('skill_run_agency_idx').on(t.agencyId, desc(t.createdAt)),
  ],
);

/**
 * A platform skill switched away from its default (ADR 0058). No row = on. `user_id` null is the
 * agency's own switch (its owners and admins); a row with a user is that member's own switch. The
 * two never override each other. `skill_key` is a key of the catalog in core, never free text.
 */
export const skillSwitch = pgTable(
  'skill_switch',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
    skillKey: varchar('skill_key', { length: 40 }).notNull(),
    enabled: boolean('enabled').notNull(),
    changedBy: uuid('changed_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('skill_switch_holder_key_idx').on(t.agencyId, sql`coalesce(${t.userId}, '00000000-0000-0000-0000-000000000000'::uuid)`, t.skillKey),
  ],
);

// ── Deals (docs/adr/0063) ───────────────────────────────────────────────────

/** The seven stages of a sale, in order (ADR 0063 §1). A deal never moves backwards by itself. */
export const dealStageEnum = pgEnum('deal_stage', ['appraisal', 'listing', 'marketing', 'offers', 'negotiation', 'contract', 'settlement']);

/**
 * One sale, from appraisal to settlement (ADR 0063): one open deal per property at a time. Opened and
 * moved by the deal sync from what the platform already knows (an appraisal, the listing's status, an
 * offer); its contract details and settlement are the agent's. Sales only (rentals come later).
 */
export const deal = pgTable(
  'deal',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => property.id, { onDelete: 'cascade' }),
    /** The campaign's listing, once there is one (an appraisal deal has none yet). */
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    stage: dealStageEnum('stage').notNull(),
    /** open | settled | withdrawn. */
    status: varchar('status', { length: 12 }).notNull().default('open'),
    /** Whose deal it is: the listing's lead agent, or the appraisal's. */
    agentId: uuid('agent_id').references(() => user.id, { onDelete: 'set null' }),
    vendorContactId: uuid('vendor_contact_id').references(() => contact.id, { onDelete: 'set null' }),
    buyerContactId: uuid('buyer_contact_id').references(() => contact.id, { onDelete: 'set null' }),
    salePrice: numeric('sale_price', { precision: 14, scale: 2 }),
    contractDate: date('contract_date'),
    depositAmount: numeric('deposit_amount', { precision: 14, scale: 2 }),
    depositPaidOn: date('deposit_paid_on'),
    settlementDate: date('settlement_date'),
    buyerSolicitor: text('buyer_solicitor'),
    settledAt: timestamp('settled_at', { withTimezone: true }),
    /**
     * The commission, set by the agency (ADR 0064): `percent` of the sale price (`commission_rate`, e.g.
     * 2.2) or a `fixed` fee, excluding GST. Amounts are worked out in SQL (COMMISSION_SQL), never stored.
     */
    commissionBasis: varchar('commission_basis', { length: 8 }),
    commissionRate: numeric('commission_rate', { precision: 6, scale: 3 }),
    commissionFixed: numeric('commission_fixed', { precision: 14, scale: 2 }),
    /** The agent's share in percent for this deal; null = their profile's split. */
    agentSplit: numeric('agent_split', { precision: 5, scale: 2 }),
    /** When the agency paid the agent their share. */
    commissionPaidOn: date('commission_paid_on'),
    ...timestamps,
  },
  (t) => [
    // ADR 0075: one open deal per address PER AGENCY — several agencies may sell one home (open listings).
    uniqueIndex('deal_open_agency_property_idx').on(t.agencyId, t.propertyId).where(sql`status = 'open'`),
    index('deal_agency_status_stage_idx').on(t.agencyId, t.status, t.stage),
    index('deal_listing_idx').on(t.listingId),
  ],
);

/**
 * A deal's conditions (ADR 0063 §3): the four standard ones, made when the deal reaches Contract, and any
 * the agent adds. Each has a due date and, once met, a done date.
 */
export const dealCondition = pgTable(
  'deal_condition',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deal.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    /** cooling_off | finance | building_pest | unconditional | custom. */
    kind: varchar('kind', { length: 16 }).notNull(),
    label: varchar('label', { length: 80 }).notNull(),
    dueOn: date('due_on'),
    doneAt: timestamp('done_at', { withTimezone: true }),
    sort: integer('sort').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('deal_condition_agency_id_fk_idx').on(t.agencyId),
    index('deal_condition_deal_idx').on(t.dealId, t.sort)],
);

/** What happened to a deal, newest last (ADR 0063 §3): stage moves, settling, a condition met. */
export const dealEvent = pgTable(
  'deal_event',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deal.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    /** opened | stage | settled | withdrawn | condition | edited. */
    kind: varchar('kind', { length: 16 }).notNull(),
    fromStage: dealStageEnum('from_stage'),
    toStage: dealStageEnum('to_stage'),
    /** True when the deal sync did it; then `actorId` is null. */
    auto: boolean('auto').notNull().default(false),
    actorId: uuid('actor_id').references(() => user.id, { onDelete: 'set null' }),
    /** One line from SQL facts — "listing went live", "Finance approval met". Never model text. */
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('deal_event_agency_id_fk_idx').on(t.agencyId),
    index('deal_event_deal_idx').on(t.dealId, t.createdAt)],
);


// ── Template email (docs/adr/0022) ──────────────────────────────────────────

/** A directory filter an agent saved, to choose recipients from. */
export const contactFilter = pgTable(
  'contact_filter',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** A ContactListQuery (q, role, source, assigned, archived), parsed on every read. */
    query: jsonb('query').notNull(),
    ...timestamps,
  },
  (t) => [
    index('contact_filter_agency_id_fk_idx').on(t.agencyId),
    index('contact_filter_user_idx').on(t.userId, desc(t.createdAt))],
);

export const emailTemplateStatusEnum = pgEnum('email_template_status', [
  'draft',
  'pending_approval',
  'approved',
  'retired',
]);

/**
 * A marketing email the agency may send in bulk. Anyone may draft one; only
 * an owner/admin approves it, and only an approved one can be used. Approved
 * templates are not edited — retire and write a new one, so a sent email can
 * always be traced to the exact text approved.
 */
export const emailTemplate = pgTable(
  'email_template',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    subject: text('subject').notNull(),
    /** Plain text with merge fields like {{first_name}}. */
    body: text('body').notNull(),
    status: emailTemplateStatusEnum('status').notNull().default('draft'),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    approvedBy: uuid('approved_by').references(() => user.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    /**
     * ADR 0043: usable by everyone in the agency (made by an owner/admin), or only by its
     * author (made by an agent). A template is ready when saved — there is no approval step.
     */
    agencyWide: boolean('agency_wide').notNull().default(false),
    /**
     * ADR 0074: `email` or `sms` (later others, e.g. WhatsApp). An SMS template has no subject (stored
     * as ''). Every email path asks for `email` (`mayUseTemplate`, `usableTemplateSql`), so an SMS
     * template is never sent as an email.
     */
    channel: varchar('channel', { length: 8 }).notNull().default('email'),
    ...timestamps,
  },
  (t) => [index('email_template_agency_idx').on(t.agencyId, t.status)],
);

export const emailBatchStatusEnum = pgEnum('email_batch_status', [
  'prepared',
  'approved_sending',
  'sent',
  'expired',
  'cancelled',
]);

/**
 * One Prepare → Approve & Send. The recipients, the template text and the
 * filter are FROZEN when it is prepared; nothing that changes afterwards
 * (except a contact opting out, re-checked at send) alters what was shown.
 */
export const emailBatch = pgTable(
  'email_batch',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id')
      .notNull()
      .references(() => emailTemplate.id, { onDelete: 'restrict' }),
    filterId: uuid('filter_id').references(() => contactFilter.id, { onDelete: 'set null' }),
    /** The template's name, subject and body as approved, at Prepare. */
    templateSnapshot: jsonb('template_snapshot').notNull(),
    /** The filter's name and query, at Prepare. */
    filterSnapshot: jsonb('filter_snapshot').notNull(),
    /**
     * Prepared from a listing's Matching buyers tab (ADR 0060): the listing, and its merge values
     * (`listing_address`, `listing_price`, `listing_link`) frozen at Prepare like the template — what
     * the agent reviewed is what is sent, even if the listing changes or goes.
     */
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    listingSnapshot: jsonb('listing_snapshot'),
    /**
     * ADR 0074 part 2: `email` or `sms` (CHECK). Every email path asks for `email`, so an SMS batch is never
     * sent as an email; an SMS batch's recipients carry the number and the number it goes from.
     */
    channel: varchar('channel', { length: 8 }).notNull().default('email'),
    status: emailBatchStatusEnum('status').notNull().default('prepared'),
    preparedAt: timestamp('prepared_at', { withTimezone: true }).notNull().defaultNow(),
    /** prepared_at + 48 h. Past it, the batch cannot be approved. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('email_batch_agency_idx').on(t.agencyId, desc(t.preparedAt)),
    index('email_batch_user_idx').on(t.userId, desc(t.preparedAt)),
  ],
);

export const emailRecipientStatusEnum = pgEnum('email_recipient_status', [
  'queued',
  'sending',
  'sent',
  'failed',
  'skipped',
]);

/** One person in a batch, frozen at Prepare: who, which address, and why skipped if skipped. */
export const emailBatchRecipient = pgTable(
  'email_batch_recipient',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => emailBatch.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contact.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    email: text('email'),
    status: emailRecipientStatusEnum('status').notNull(),
    /** Why skipped: opted_out, archived, no_consent, no_email, batch_limit, dev_allowlist (recently_emailed: old batches only, ADR 0043). */
    skipReason: varchar('skip_reason', { length: 32 }),
    /** Skipped at Prepare, or only at the moment of sending. */
    skippedAtSend: boolean('skipped_at_send').notNull().default(false),
    threadId: uuid('thread_id').references(() => mailThread.id, { onDelete: 'set null' }),
    mailMessageId: uuid('mail_message_id').references(() => mailMessage.id, { onDelete: 'set null' }),
    /** ADR 0074 part 2, an SMS batch: the mobile (E.164) frozen at Prepare, the number it goes from, and the text. */
    phone: varchar('phone', { length: 20 }),
    phoneNumberId: uuid('phone_number_id').references((): AnyPgColumn => phoneNumber.id, { onDelete: 'set null' }),
    smsMessageId: uuid('sms_message_id').references((): AnyPgColumn => smsMessage.id, { onDelete: 'set null' }),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('email_batch_recipient_sms_message_id_fk_idx').on(t.smsMessageId),
    uniqueIndex('email_batch_recipient_unique_idx').on(t.batchId, t.contactId),
    index('email_batch_recipient_status_idx').on(t.batchId, t.status),
  ],
);

// ── Console assistant (docs/adr/0025) ───────────────────────────────────────

/**
 * One person's conversation with the console assistant. Seen and continued
 * by its author only — not even an admin (ADR 0025 Q5). Deleted 30 days after
 * its last turn by the cron tick.
 *
 * `handles` is the server's map from the short names the model was shown
 * (`C1`, `L3`, `S1`…) to row ids — `{ "C1": { "k": "contact", "id": "…" } }`.
 * The model never sees an id; anything it refers to is looked up here and
 * then checked again, as this person, by the scoped query that uses it.
 */
export const assistantConversation = pgTable(
  'assistant_conversation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Which console it was started in: `agent` or `agency`. */
    surface: varchar('surface', { length: 16 }).notNull(),
    /**
     * What this chat may do (ADR 0088), from `CHAT_SCOPES` in core. Written once, when it is made.
     * Null: a chat from before that ADR.
     */
    chatScope: varchar('chat_scope', { length: 32 }),
    /** The first question, cut short — the list's label. */
    title: text('title').notNull(),
    handles: jsonb('handles').notNull().default({}),
    turnCount: integer('turn_count').notNull().default(0),
    /** Set while a turn runs: one turn at a time per conversation (two tabs, a double send). */
    turnStartedAt: timestamp('turn_started_at', { withTimezone: true }),
    lastTurnAt: timestamp('last_turn_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    index('assistant_conversation_agency_id_fk_idx').on(t.agencyId),
    index('assistant_conversation_user_idx').on(t.userId, desc(t.lastTurnAt)),
    index('assistant_conversation_last_turn_idx').on(t.lastTurnAt),
  ],
);

/**
 * One question and its answer. `api_messages` is exactly what was sent to and
 * received from the model in this turn — replayed verbatim, append-only, on
 * the next turn (so earlier turns are never edited, which keeps the prompt
 * cache and the model's own reasoning blocks valid). Null on a failed turn,
 * which is shown but never replayed. `frames` are the lists the panel drew,
 * rendered from SQL.
 */
export const assistantTurn = pgTable(
  'assistant_turn',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => assistantConversation.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    /** `done` or `failed`. */
    status: varchar('status', { length: 16 }).notNull(),
    userText: text('user_text').notNull(),
    answer: text('answer').notNull().default(''),
    frames: jsonb('frames').notNull().default([]),
    apiMessages: jsonb('api_messages'),
    error: text('error'),
    model: text('model'),
    toolCalls: integer('tool_calls').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('assistant_turn_seq_idx').on(t.conversationId, t.seq)],
);

/**
 * An assistant task (ADR 0040): a plan of up to 10 steps the person approved
 * once, on one card. Its steps are `proposed_action` rows (`task_id`,
 * `task_seq`) run in order by the minute tick, as the approver as they are
 * then; one that fails stops the task. Lives up to 30 days.
 */
export const assistantTask = pgTable(
  'assistant_task',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => assistantConversation.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    /** proposed → active → done | failed | cancelled | expired. */
    status: varchar('status', { length: 16 }).notNull().default('proposed'),
    /** The step that stopped it, and why — for the card and the model. */
    error: text('error'),
    /** No step runs after this (30 days from when it was planned). */
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('assistant_task_conversation_id_fk_idx').on(t.conversationId),
    index('assistant_task_user_idx').on(t.userId, t.status), index('assistant_task_agency_idx').on(t.agencyId, t.status)],
);

/**
 * What a person set up in a skill's chat to run on a clock (ADR 0089). `kind` says which skill's runner it is; `spec` is that
 * runner's, validated in core. `agent` and agency alike: it runs as its owner, as they are at run time. "Delete" archives.
 */
export const automation = pgTable(
  'automation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** The chat it was made in, for its link. Chats are deleted after 30 days; the automation is not. */
    conversationId: uuid('conversation_id').references(() => assistantConversation.id, { onDelete: 'set null' }),
    /** The platform skill it came from, and the switch every run needs on. */
    skillKey: varchar('skill_key', { length: 48 }).notNull(),
    kind: varchar('kind', { length: 32 }).notNull(),
    name: text('name').notNull(),
    spec: jsonb('spec').notNull(),
    cadence: scheduleCadenceEnum('cadence').notNull(),
    sendAtMinute: integer('send_at_minute').notNull().default(420),
    sendOnWeekday: integer('send_on_weekday'),
    intervalMinutes: integer('interval_minutes'),
    timezone: text('timezone').notNull(),
    /** active | paused | archived. */
    status: varchar('status', { length: 12 }).notNull().default('active'),
    /** Why it is paused, when the system paused it. */
    pausedReason: text('paused_reason'),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('automation_conversation_id_fk_idx').on(t.conversationId),
    index('automation_due_idx').on(t.nextRunAt).where(sql`status = 'active'`),
    index('automation_agency_idx').on(t.agencyId, t.status),
    index('automation_user_idx').on(t.userId, t.status),
  ],
);

/** One run of an automation: its people, frozen when it starts, and how far it has got. */
export const automationRun = pgTable(
  'automation_run',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    automationId: uuid('automation_id')
      .notNull()
      .references(() => automation.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** schedule | manual. */
    trigger: varchar('trigger', { length: 12 }).notNull().default('schedule'),
    /** The slot. With the unique index, what makes a double-fired tick harmless. */
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    /** running | done | stopped | failed | skipped. */
    status: varchar('status', { length: 12 }).notNull().default('running'),
    /** Who this run is for, frozen when it starts. */
    contactIds: jsonb('contact_ids').notNull().default([]),
    /** How many of `contactIds` have been handled. */
    cursor: integer('cursor').notNull().default(0),
    sent: integer('sent').notNull().default(0),
    failed: integer('failed').notNull().default(0),
    skipped: integer('skipped').notNull().default(0),
    /** Why it stopped or was skipped, in words for the person. */
    detail: text('detail'),
    /** While a tick is working on it. Past this, another tick may carry on. */
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('automation_run_slot_idx').on(t.automationId, t.scheduledFor),
    index('automation_run_recent_idx').on(t.automationId, desc(t.createdAt)),
    index('automation_run_agency_idx').on(t.agencyId, desc(t.createdAt)),
    index('automation_run_running_idx').on(t.leaseUntil).where(sql`status = 'running'`),
  ],
);

/**
 * A workflow (ADR 0041 Part B): WHEN one trigger, IF its conditions, THEN its actions — a spec from
 * the fixed catalog (packages/core/src/workflows/catalog.ts), never code. It runs as its owner, as
 * they are at run time. `mine`: only the owner's own leads and contacts; `agency`: the whole agency
 * (owners/admins only). "Delete" archives.
 */
export const workflow = pgTable(
  'workflow',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    scope: varchar('scope', { length: 8 }).notNull().default('mine'),
    name: varchar('name', { length: 80 }).notNull(),
    /** The validated spec: { trigger, conditions, actions }, record ids resolved. */
    spec: jsonb('spec').notNull(),
    /** active | paused | archived. */
    status: varchar('status', { length: 12 }).notNull().default('active'),
    /** Why it is paused, when the system paused it (its owner left, a limit). */
    pausedReason: text('paused_reason'),
    version: integer('version').notNull().default(1),
    /** ADR 0107: how many runs an `assign_in_turn` step has given out — the next one goes to member `turn % n`. */
    turn: integer('turn').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('workflow_agency_idx').on(t.agencyId, t.status), index('workflow_owner_idx').on(t.ownerId, t.status)],
);

/**
 * Something that happened, written in the SAME transaction as the change (a transactional outbox,
 * ADR 0041): a rolled-back change emits nothing. Ids only — no text. The minute tick matches each to
 * workflows once. `origin = workflow`: caused by a workflow's own action — never triggers one (v1).
 */
export const workflowEvent = pgTable(
  'workflow_event',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 32 }).notNull(),
    leadId: uuid('lead_id'),
    contactId: uuid('contact_id'),
    listingId: uuid('listing_id'),
    appointmentId: uuid('appointment_id'),
    actorId: uuid('actor_id'),
    /** person | website | workflow | system. */
    origin: varchar('origin', { length: 12 }).notNull().default('person'),
    /** The trigger's own facts: `{ to: 'closed' }`, `{ source: 'website' }`, `{ days: 3 }`. Never free text. */
    data: jsonb('data').notNull().default({}),
    /** For events found by a scan (lead.no_reply): one per thing it is about. */
    dedupeKey: text('dedupe_key'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    /**
     * PLATFORM-PLAN 3.1: an event that throws is retried, not spent. `attempts` failures so far; `retry_at` the
     * earliest next claim; `failed_at` set (with `processed_at`) when the last attempt failed — the dead letter,
     * kept for the admin to see and replay. `last_error` is the message only.
     */
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    retryAt: timestamp('retry_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
  },
  (t) => [
    index('workflow_event_pending_idx').on(t.occurredAt).where(sql`processed_at is null`),
    index('workflow_event_failed_idx').on(desc(t.failedAt)).where(sql`failed_at is not null`),
    uniqueIndex('workflow_event_dedupe_idx').on(t.agencyId, t.dedupeKey).where(sql`dedupe_key is not null`),
  ],
);

/** One workflow run for one event — never two (the unique index). Its actions are an ADR 0040 task. */
export const workflowRun = pgTable(
  'workflow_run',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    workflowId: uuid('workflow_id')
      .notNull()
      .references(() => workflow.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id').references(() => workflowEvent.id, { onDelete: 'set null' }),
    /** started | skipped | failed (the run itself; its steps' outcomes are on its task). */
    status: varchar('status', { length: 12 }).notNull().default('started'),
    taskId: uuid('task_id').references(() => assistantTask.id, { onDelete: 'set null' }),
    /** The record it acted on, for the run log: a contact's or lead's id. */
    contactId: uuid('contact_id'),
    leadId: uuid('lead_id'),
    error: text('error'),
    /**
     * What the AI chose at the start (ADR 0067): `{ choice, reason, by }` — `choice` one of the workflow's own
     * labels or null for "Not sure"; `by` 'ai', or why the AI was not asked ('off', 'budget', 'no_text', 'failed').
     * Null on a workflow with no decision.
     */
    decision: jsonb('decision').$type<{ choice: string | null; reason: string; by: 'ai' | 'off' | 'budget' | 'no_text' | 'failed' | 'unavailable' }>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('workflow_run_event_id_fk_idx').on(t.eventId),
    uniqueIndex('workflow_run_once_idx').on(t.workflowId, t.eventId),
    index('workflow_run_recent_idx').on(t.workflowId, desc(t.createdAt)),
    /** The Control Centre (ADR 0091): an agency's runs, newest first. */
    index('workflow_run_agency_idx').on(t.agencyId, desc(t.createdAt)),
    /** ADR 0103: each workflow step finds its run by task, to see whether the person has replied. */
    index('workflow_run_task_id_idx').on(t.taskId).where(sql`task_id is not null`),
  ],
);

/**
 * An action the assistant PROPOSED and only a person may run (ADR 0025 §1, §7).
 *
 * `args` are frozen and RESOLVED — row ids, instants, the exact text — never
 * the model's references. `card` is the snapshot the person saw, built from the
 * database at proposal time, so the audit shows exactly what was approved.
 * Approve claims the row (`proposed` → `running`) in the same transaction that
 * runs it, so a double click runs it once. Kept after its conversation is
 * purged (`set null`): it is the audit.
 */
export const proposedAction = pgTable(
  'proposed_action',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => assistantConversation.id, { onDelete: 'set null' }),
    turnId: uuid('turn_id'),
    /** assistant: a card in a conversation; workflow: a workflow's step or draft (ADR 0041). */
    origin: varchar('origin', { length: 12 }).notNull().default('assistant'),
    /** The contact it is about, for the timeline. */
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
    tool: varchar('tool', { length: 48 }).notNull(),
    args: jsonb('args').notNull(),
    card: jsonb('card').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('proposed'),
    /** `conversation:tool_use_id`: a retried model request cannot make a second card. */
    idempotencyKey: text('idempotency_key').notNull(),
    runAt: timestamp('run_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => user.id, { onDelete: 'set null' }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /**
     * When the model was told how this card ended (ADR 0039 Phase 1): set as the
     * outcome goes into a turn's <card_updates>, cleared again if that turn fails
     * (a failed turn is never replayed, so the model would not have seen it).
     */
    reportedAt: timestamp('reported_at', { withTimezone: true }),
    /**
     * A step of an assistant task (ADR 0040): the task it belongs to and its
     * place in it. A step is a card like any other — frozen args, the same
     * execute(), the same re-checks — that waits (`blocked`) until the step
     * before it is done, then runs at its time.
     */
    taskId: uuid('task_id').references((): AnyPgColumn => assistantTask.id, { onDelete: 'cascade' }),
    taskSeq: integer('task_seq'),
    /** Per-step state for multi-step tools, so a resumed run skips what is done. */
    steps: jsonb('steps').notNull().default({}),
    result: jsonb('result'),
    error: text('error'),
    ...timestamps,
  },
  (t) => [
    index('proposed_action_conversation_id_fk_idx').on(t.conversationId),
    uniqueIndex('proposed_action_idempotency_idx').on(t.idempotencyKey),
    index('proposed_action_user_idx').on(t.userId, desc(t.createdAt)),
    /** The Control Centre (ADR 0091): what waits for a person, across the agency. */
    index('proposed_action_waiting_idx').on(t.agencyId).where(sql`status = 'proposed'`),
  ],
);

/**
 * A saved dashboard (ADR 0027): a list of widgets from the FIXED registry in
 * packages/core/src/widgets — `{ widget, params }`, re-parsed on every read —
 * never code, SQL or numbers. Saved by owners/admins only; opened by signed-in
 * members of the same agency per `audience`; every figure computed AS THE
 * VIEWER. No share link exists.
 */
export const dashboard = pgTable(
  'dashboard',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    widgets: jsonb('widgets').notNull(),
    /** `private` (its creator), `admins` (owners and admins), `agency` (every active member). */
    audience: varchar('audience', { length: 16 }).notNull().default('admins'),
    /** ADR 0047: `{ colors: ['#RRGGBB', …] }` when the person asked for colours; null = the console's palette. */
    theme: jsonb('theme'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('dashboard_agency_idx').on(t.agencyId, desc(t.createdAt))],
);

/**
 * The dashboard gap log (ADR 0036, decided Q2): a figure somebody asked the
 * assistant for that the semantic catalog cannot make — so it becomes a
 * backlog, not an approximation. Read by the platform team, never shown to
 * the model. `request` is the person's own words, trimmed; the nearest
 * dataset / measure are what the model thought was closest, if any.
 */
export const dashboardGapLog = pgTable(
  'dashboard_gap_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    request: text('request').notNull(),
    nearestDataset: varchar('nearest_dataset', { length: 40 }),
    wanted: text('wanted'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('dashboard_gap_log_agency_id_fk_idx').on(t.agencyId),
    index('dashboard_gap_log_dataset_idx').on(t.nearestDataset, desc(t.createdAt))],
);

// ── Open questions on an agency's data (docs/adr/0042) ─────────────────────

/**
 * The ticket an open query runs under (ADR 0042 L4). Inserted INSIDE the
 * query's own transaction and rolled back with it, so it is never committed
 * and no other session ever sees one. The `ai` schema's views keep only the
 * rows of the agency whose ticket `ai.ticket` names. RLS on, no policy, no
 * grant: `ai_reader` cannot read it — only `ai.ticket_agency()` can.
 */
export const aiQueryTicket = pgTable('ai_query_ticket', {
  id: uuid('id').primaryKey().defaultRandom(),
  agencyId: uuid('agency_id')
    .notNull()
    .references(() => agency.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
},
  (t) => [
    index('ai_query_ticket_agency_id_fk_idx').on(t.agencyId),
  ],
);

/**
 * Every open query that ran (ADR 0042): who, what, how long, how it ended.
 * The per-agency hourly cap counts these. `sql` is the model's query as it
 * was run; never shown to anyone but the platform team. Kept 90 days.
 */
export const aiQueryLog = pgTable(
  'ai_query_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    /** `assistant` (run_query in a turn) or `tile` (an open tile on a dashboard). */
    via: varchar('via', { length: 16 }).notNull(),
    sql: text('sql').notNull(),
    /** `ok`, `rejected` (the guard said no), `error` (Postgres said no), `too_slow`, `capped`. */
    outcome: varchar('outcome', { length: 16 }).notNull(),
    detail: text('detail'),
    ms: integer('ms'),
    rows: integer('rows'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ai_query_log_agency_idx').on(t.agencyId, desc(t.createdAt))],
);

// ── Listing import (docs/adr/0029) ──────────────────────────────────────────

/**
 * One CSV import: uploaded → mapped → validating → validated → importing →
 * done | failed | cancelled. Worked through in chunks of ~100 rows, by the open
 * page and by the cron tick (so a closed tab loses nothing). `file_text` is
 * the uploaded file, kept 30 days after the import finishes, then cleared.
 */
export const listingImport = pgTable(
  'listing_import',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    fileName: text('file_name').notNull(),
    fileHash: varchar('file_hash', { length: 64 }).notNull(),
    fileText: text('file_text'),
    /** What is imported (ADR 0029 amendment): `listings`, or `contacts` — the same job, its own columns and steps. */
    kind: varchar('kind', { length: 16 }).notNull().default('listings'),
    /** Where the rows came from (ADR 0029 amendment): an uploaded `csv` or `xlsx`, or a Google `sheet`. */
    source: varchar('source', { length: 16 }).notNull().default('csv'),
    /** A sheet's `{ spreadsheetId, tab, title }`, so Re-import reads the same file and tab. Null for an upload. */
    sourceRef: jsonb('source_ref'),
    headers: jsonb('headers').notNull().default([]),
    /** Our field → the file's column index (or null). */
    mapping: jsonb('mapping').notNull().default({}),
    /**
     * The fields of `mapping` a model suggested (ADR 0056 step 1) rather than the header synonyms —
     * marked on the mapping screen for the uploader to check. A field drops out once they change it.
     */
    aiMapped: jsonb('ai_mapped').notNull().default([]),
    /**
     * The uploader asked for AI fixes in the dry run (ADR 0056 step 2): rows that fail the check are
     * sent, their mapped fields only, for a proposed fix. Off unless ticked — it sends personal details.
     */
    aiClean: boolean('ai_clean').notNull().default(false),
    status: varchar('status', { length: 16 }).notNull().default('mapped'),
    /** `live` | `draft` (owner/admin) or `pending` (an agent's import, ADR 0014). */
    mode: varchar('mode', { length: 16 }).notNull().default('pending'),
    /** Admin-only "Update from file": rows matching an active listing update it instead of skipping. */
    updateDuplicates: boolean('update_duplicates').notNull().default(false),
    totalRows: integer('total_rows').notNull().default(0),
    /** A short lease on the job, so two workers never run the same chunk. */
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    purgedAt: timestamp('purged_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('listing_import_agency_idx').on(t.agencyId, desc(t.createdAt))],
);

/** One row of an import: the cells, what they became, and what happened. */
export const listingImportRow = pgTable(
  'listing_import_row',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    importId: uuid('import_id')
      .notNull()
      .references(() => listingImport.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    /** The file's cells; cleared with the file after 30 days. */
    raw: jsonb('raw'),
    /** After mapping, validation and geocoding — what the import writes. */
    normalized: jsonb('normalized'),
    /** pending | valid | error | duplicate | imported | updated | failed | skipped */
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    errors: jsonb('errors').notNull().default([]),
    warnings: jsonb('warnings').notNull().default([]),
    duplicateOfListingId: uuid('duplicate_of_listing_id').references(() => listing.id, { onDelete: 'set null' }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    /** A contacts import's row: the contact it made (ADR 0029 amendment). */
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
    /** Per photo link: pending | done | failed (with why). */
    photos: jsonb('photos').notNull().default([]),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('listing_import_row_number_idx').on(t.importId, t.rowNumber),
    index('listing_import_row_status_idx').on(t.importId, t.status),
  ],
);

// ── Phone & SMS (docs/adr/0070) ─────────────────────────────────────────────

/**
 * The agency's own Twilio account (bring-your-own, ADR 0070). One per agency. The API key secret is
 * encrypted like an integration token (AES-256-GCM, `<id>:twilio_api_secret` as AAD); the SIDs are
 * identifiers, not secrets. KYC is the account's Twilio regulatory bundle, read back from Twilio.
 *
 * ADR 0087: `ownerUserId` null is the agency's own account (one per agency); set, it is that member's
 * own Twilio (one per member per agency), which only they may use.
 */
export const phoneAccount = pgTable('phone_account', {
  id: uuid('id').primaryKey().defaultRandom(),
  agencyId: uuid('agency_id')
    .notNull()
    .references(() => agency.id, { onDelete: 'cascade' }),
  ownerUserId: uuid('owner_user_id').references(() => user.id, { onDelete: 'cascade' }),
  /**
   * ADR 0090: byo = an account the agency or agent made and connected with its key; managed = a
   * subaccount the platform made under its own Twilio, whose SID is `accountSid`. A member's own
   * account is always byo (CHECK).
   */
  kind: varchar('kind', { length: 8 }).notNull().default('byo'),
  accountSid: varchar('account_sid', { length: 64 }).notNull(),
  apiKeySid: varchar('api_key_sid', { length: 64 }).notNull(),
  apiKeySecret: text('api_key_secret').notNull(),
  /**
   * ADR 0096: a managed subaccount's Auth Token, encrypted (AAD `<id>:twilio_auth_token`), to check
   * `X-Twilio-Signature` on its numbers' webhooks. Null on byo accounts: we never hold an agency's own token.
   */
  authToken: text('auth_token'),
  /** During a rotation only: the secondary token, accepted alongside `authToken` until it is promoted. */
  authTokenNext: text('auth_token_next'),
  /** Twilio's name for the account, to show which one is connected. */
  friendlyName: text('friendly_name'),
  /** unknown | none | pending | needs_fix | approved. From Twilio's regulatory bundles for AU mobile numbers. */
  kycStatus: varchar('kyc_status', { length: 16 }).notNull().default('unknown'),
  /** The approved bundle numbers are bought under. */
  bundleSid: varchar('bundle_sid', { length: 64 }),
  /** Twilio's words when it needs a fix — shown to the owner. */
  kycNote: text('kyc_note'),
  kycCheckedAt: timestamp('kyc_checked_at', { withTimezone: true }),
  /** connected | error (the key stopped working). */
  status: varchar('status', { length: 12 }).notNull().default('connected'),
  error: text('error'),
  connectedBy: uuid('connected_by').references(() => user.id, { onDelete: 'set null' }),
  /**
   * ADR 0072: the Elastic SIP trunk made on the agency's Twilio so Retell can place calls from its
   * numbers. The password is encrypted like the API secret (AAD `<id>:sip_password`).
   */
  sipTrunkSid: varchar('sip_trunk_sid', { length: 64 }),
  sipDomain: varchar('sip_domain', { length: 128 }),
  sipUsername: varchar('sip_username', { length: 64 }),
  sipPassword: text('sip_password'),
  ...timestamps,
}, (t) => [
  uniqueIndex('phone_account_agency_idx').on(t.agencyId).where(sql`owner_user_id is null`),
  uniqueIndex('phone_account_owner_idx').on(t.agencyId, t.ownerUserId).where(sql`owner_user_id is not null`),
]);

/**
 * ADR 0090: the four fields we change on a number we take over, as Twilio had them, so they can be put
 * back. Null = Twilio had none (or it was our own URL from before). A number routed by an application,
 * a trunk or a Messaging Service is refused, never taken over, so nothing else is ever changed.
 */
export type PreviousWebhooks = {
  smsUrl: string | null;
  smsMethod: string | null;
  voiceUrl: string | null;
  voiceMethod: string | null;
  /** ISO time it was saved. */
  savedAt: string;
};

/**
 * One agent's Twilio number on the agency's account (ADR 0070): their missed calls forward to it and
 * texts to their callers come from it. `callerId*` is the agent's own mobile, verified in Twilio so a
 * call back shows their real number.
 */
export const phoneNumber = pgTable(
  'phone_number',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /**
     * ADR 0087: the Twilio account the number lives on, whose key every call about it uses — the
     * agency's or the agent's own. Null once that account is disconnected (the number is no longer active).
     */
    accountId: uuid('account_id').references(() => phoneAccount.id, { onDelete: 'set null' }),
    /** E.164, e.g. +61480999888. */
    e164: varchar('e164', { length: 20 }).notNull(),
    /** Twilio's SID. Unique among active numbers only (ADR 0087): an agent's own number comes back as a new row in a new agency, and the old row keeps the old agency's history. */
    numberSid: varchar('number_sid', { length: 64 }).notNull(),
    /** The agent's own mobile in E.164 — what they verify as their caller ID. */
    callerIdE164: varchar('caller_id_e164', { length: 20 }),
    /** none | pending | verified. */
    callerIdStatus: varchar('caller_id_status', { length: 12 }).notNull().default('none'),
    callerIdCheckedAt: timestamp('caller_id_checked_at', { withTimezone: true }),
    /** When a test call reached this number by the agent's no-answer forwarding. */
    forwardingTestedAt: timestamp('forwarding_tested_at', { withTimezone: true }),
    /**
     * active | released | left. A released number is kept for its messages' history. `left` (ADR 0087):
     * on the agent's own Twilio when they left the agency — theirs still, its history the agency's.
     */
    status: varchar('status', { length: 12 }).notNull().default('active'),
    /** ADR 0072: when this number was registered with Retell for AI calls (PROVISIONAL until tried live). */
    retellRegisteredAt: timestamp('retell_registered_at', { withTimezone: true }),
    retellError: text('retell_error'),
    /**
     * ADR 0090: where Twilio sent this number's texts and calls before we pointed it here — set only
     * for a number that already existed on a byo account, put back when it stops being used here.
     */
    previousWebhooks: jsonb('previous_webhooks').$type<PreviousWebhooks>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('phone_number_agent_idx').on(t.agencyId, t.userId).where(sql`status = 'active'`),
    uniqueIndex('phone_number_sid_active_idx').on(t.numberSid).where(sql`status = 'active'`),
    index('phone_number_e164_idx').on(t.e164),
  ],
);

/** One text, in or out, on an agent's Twilio number (ADR 0070). A conversation is (number, counterpart). */
export const smsMessage = pgTable(
  'sms_message',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    phoneNumberId: uuid('phone_number_id')
      .notNull()
      .references(() => phoneNumber.id, { onDelete: 'cascade' }),
    /** The other side, E.164. */
    counterpart: varchar('counterpart', { length: 20 }).notNull(),
    contactId: uuid('contact_id').references((): AnyPgColumn => contact.id, { onDelete: 'set null' }),
    direction: mailDirectionEnum('direction').notNull(),
    body: text('body').notNull(),
    /** received | queued | sent | delivered | failed | undelivered. */
    status: varchar('status', { length: 12 }).notNull(),
    /** Twilio's message SID. Unique: a webhook delivered twice is a no-op. */
    providerSid: varchar('provider_sid', { length: 64 }).unique(),
    error: text('error'),
    sentBy: uuid('sent_by').references(() => user.id, { onDelete: 'set null' }),
    /** What composed it (null = a person). e.g. `missed_call_text` (Phase 3.2). */
    kind: varchar('kind', { length: 32 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sms_message_conv_idx').on(t.phoneNumberId, t.counterpart, t.createdAt),
    index('sms_message_agency_idx').on(t.agencyId, desc(t.createdAt)),
    index('sms_message_contact_idx').on(t.contactId),
  ],
);

/** When each member last opened each SMS conversation. Unread is per person, like `mail_read`. */
export const smsRead = pgTable(
  'sms_read',
  {
    phoneNumberId: uuid('phone_number_id')
      .notNull()
      .references(() => phoneNumber.id, { onDelete: 'cascade' }),
    counterpart: varchar('counterpart', { length: 20 }).notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sms_read_agency_id_fk_idx').on(t.agencyId),
    primaryKey({ columns: [t.phoneNumberId, t.counterpart, t.userId] })],
);

/** A number that replied STOP to one agency: it is never texted by that agency again until it replies START. */
export const smsOptOut = pgTable(
  'sms_opt_out',
  {
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    e164: varchar('e164', { length: 20 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.agencyId, t.e164] })],
);

/**
 * A call on an agent's Twilio number (ADR 0070): `test` — the forwarding test the app placed;
 * `missed` — a real caller the agent did not answer, forwarded here (Phase 3.2 acts on these).
 */
export const phoneCall = pgTable(
  'phone_call',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    phoneNumberId: uuid('phone_number_id')
      .notNull()
      .references(() => phoneNumber.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 12 }).notNull(),
    /** The call Twilio placed (a test) or received. Unique: a webhook twice is a no-op. */
    callSid: varchar('call_sid', { length: 64 }).unique(),
    /** The caller, E.164 (a test's own Twilio number). */
    fromE164: varchar('from_e164', { length: 20 }),
    contactId: uuid('contact_id').references((): AnyPgColumn => contact.id, { onDelete: 'set null' }),
    /** test: calling | passed | failed. missed: received. */
    status: varchar('status', { length: 12 }).notNull(),
    /**
     * A missed call (ADR 0071): what the platform did — `texted`, or why it did not: `skill_off`,
     * `private`, `not_mobile`, `opted_out`, `repeat`, `limit`, `text_failed`.
     */
    outcome: varchar('outcome', { length: 16 }),
    /** The missed-call text it sent, if any. */
    smsMessageId: uuid('sms_message_id').references((): AnyPgColumn => smsMessage.id, { onDelete: 'set null' }),
    /** A person marked it dealt with. */
    handledAt: timestamp('handled_at', { withTimezone: true }),
    handledBy: uuid('handled_by').references(() => user.id, { onDelete: 'set null' }),
    /**
     * The AI call back (ADR 0072): scheduled | calling | done | no_answer | skipped | failed; null =
     * none was planned. `aiReason` says why it was skipped. Claimed by the minute tick when due.
     */
    aiStatus: varchar('ai_status', { length: 16 }),
    aiReason: varchar('ai_reason', { length: 24 }),
    aiDueAt: timestamp('ai_due_at', { withTimezone: true }),
    /** Retell's call id. Unique: its webhook is matched on it, and a retry is a no-op. */
    aiCallId: varchar('ai_call_id', { length: 64 }).unique(),
    /** Written by Retell's model from the call: shown labelled, never as a fact (non-negotiable 7). */
    aiSummary: text('ai_summary'),
    aiTranscript: text('ai_transcript'),
    aiRecordingUrl: text('ai_recording_url'),
    /** high | medium | low — Retell's post-call classification. A label, never a number. */
    aiPriority: varchar('ai_priority', { length: 8 }),
    aiDurationS: integer('ai_duration_s'),
    aiEndedAt: timestamp('ai_ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('phone_call_number_idx').on(t.phoneNumberId, desc(t.createdAt)),
    /** The Missed calls page: an agency's missed calls, newest first. */
    index('phone_call_agency_missed_idx').on(t.agencyId, desc(t.createdAt)).where(sql`kind = 'missed'`),
    /** The minute tick: AI call-backs that are due (ADR 0072). */
    index('phone_call_ai_due_idx').on(t.aiDueAt).where(sql`ai_status = 'scheduled'`),
  ],
);

/**
 * How the agency answers a missed call (ADR 0071): the greeting a forwarded caller hears, the text they
 * get, and the daily ceilings. One row per agency; no row = the defaults in core. Whether anything is
 * sent at all is the "Missed call text" skill's (ADR 0069), never this row's.
 */
export const missedCallSetting = pgTable('missed_call_setting', {
  agencyId: uuid('agency_id')
    .primaryKey()
    .references(() => agency.id, { onDelete: 'cascade' }),
  greeting: text('greeting').notNull(),
  smsTemplate: text('sms_template').notNull(),
  textsPerAgentDay: integer('texts_per_agent_day').notNull(),
  textsPerAgencyDay: integer('texts_per_agency_day').notNull(),
  /** ADR 0072: minutes after the missed call before the AI calls back. */
  aiCallAfterMinutes: integer('ai_call_after_minutes').notNull().default(2),
  /** ADR 0072: when the AI may call, in the agency's time zone: { weekdays: [8, 20], saturday: [9, 17], sunday: null }. */
  callingHours: jsonb('calling_hours').notNull().default(sql`'{"weekdays":[8,20],"saturday":[9,17],"sunday":null}'::jsonb`),
  aiCallsPerAgentDay: integer('ai_calls_per_agent_day').notNull().default(20),
  aiCallsPerAgencyDay: integer('ai_calls_per_agency_day').notNull().default(100),
  /**
   * ADR 0074 part 2 (the user's answers, 2026-11-02). The number a text goes from when the contact's agent has
   * none (one of the agency's own; null = the owner's). Marketing and workflow texts only inside `sms_hours`
   * ([from, to) in the agency's time zone). At most `auto_texts_per_caller_day` automatic texts (missed call +
   * workflow) to one number in 24 h, and `texts_per_number_day` texts of every kind from one number.
   */
  agencyNumberId: uuid('agency_number_id').references((): AnyPgColumn => phoneNumber.id, { onDelete: 'set null' }),
  smsHours: jsonb('sms_hours').notNull().default(sql`'[9,20]'::jsonb`),
  autoTextsPerCallerDay: integer('auto_texts_per_caller_day').notNull().default(3),
  textsPerNumberDay: integer('texts_per_number_day').notNull().default(100),
  updatedBy: uuid('updated_by').references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

export type User = typeof user.$inferSelect;
export type Agency = typeof agency.$inferSelect;
export type Listing = typeof listing.$inferSelect;
export type Property = typeof property.$inferSelect;
export type Membership = typeof membership.$inferSelect;
// ── Google reviews, step 1 (docs/adr/0028) ──────────────────────────────────

/**
 * The agency's Google listing, picked by search. ONLY the place id is kept:
 * Google's Places terms allow storing a place id indefinitely and nothing
 * else — name, address, rating and reviews are fetched live each time and
 * shown with Google's attribution. Unique per agency for now (one listing
 * per agency, decided Q6); a table so several offices can come later.
 */
/**
 * ADR 0076: which connected provider is ACTIVE for a purpose, per owner — a person (or the agency) may connect
 * both Gmail and Outlook, or both calendars, and uses one of each. No row: the only one connected; both and no
 * row: Google (connecting a second one never switches by itself). Server only (RLS on, no grants).
 */
export const integrationChoice = pgTable(
  'integration_choice',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    ownerType: integrationOwnerTypeEnum('owner_type').notNull(),
    /** A user id, or the agency id when ownerType is 'agency' (as integration_account). */
    ownerId: uuid('owner_id').notNull(),
    /** mail | calendar (CHECK). */
    purpose: varchar('purpose', { length: 16 }).notNull(),
    provider: integrationProviderEnum('provider').notNull(),
    chosenBy: uuid('chosen_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [uniqueIndex('integration_choice_owner_idx').on(t.agencyId, t.ownerType, t.ownerId, t.purpose)],
);

export const agencyGooglePlace = pgTable(
  'agency_google_place',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    placeId: text('place_id').notNull(),
    pickedBy: uuid('picked_by').references(() => user.id, { onDelete: 'set null' }),
    pickedAt: timestamp('picked_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [uniqueIndex('agency_google_place_agency_idx').on(t.agencyId)],
);

// ── Assistant search (docs/adr/0031) ────────────────────────────────────────

/**
 * Embeddings of note, email and enquiry text for the assistant's search, one
 * row per chunk. Optional (EMBEDDINGS_PROVIDER); full-text works without it.
 * Filled by the cron tick, never on a write path. Rows are pruned as soon as
 * their source stops qualifying (private, deleted, archived or opted-out
 * contact, private offer), and go with their contact (cascade).
 */
export const searchEmbedding = pgTable(
  'search_embedding',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    /** `note` | `email` | `enquiry` — which table `source_id` points into. */
    sourceKind: varchar('source_kind', { length: 16 }).notNull(),
    sourceId: uuid('source_id').notNull(),
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    /** md5 of the whole source text when embedded: unchanged text is never re-embedded. */
    contentHash: text('content_hash').notNull(),
    model: varchar('model', { length: 64 }).notNull(),
    embedding: vector('embedding', { dimensions: 1024 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('search_embedding_source_idx').on(t.sourceKind, t.sourceId, t.chunkIndex),
    index('search_embedding_agency_idx').on(t.agencyId),
    index('search_embedding_vector_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);

// ── Documents and the knowledge base (docs/adr/0053) ───────────────────────

/**
 * A file the agency keeps: a contract on a contact, a report on a listing's property, or a page
 * of the agency's own knowledge base. The bytes are in a PRIVATE bucket under `storage_key`;
 * this row is what decides who may see them (`documentScopeFilters`, ADR 0053 §3).
 */
export const document = pgTable(
  'document',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    /** `record` (on a contact / a listing's property) or `knowledge` (the agency's own). */
    scope: varchar('scope', { length: 16 }).notNull().default('record'),
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id').references(() => property.id, { onDelete: 'set null' }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => lead.id, { onDelete: 'set null' }),
    /** The inbound email it arrived on, when it was an attachment. */
    mailMessageId: uuid('mail_message_id').references(() => mailMessage.id, { onDelete: 'set null' }),
    /** Null when it arrived by email. */
    uploadedBy: uuid('uploaded_by').references(() => user.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    /** contract | report | proposal | form | policy | procedure | script | template | photo | other */
    kind: varchar('kind', { length: 16 }).notNull().default('other'),
    storageKey: text('storage_key').notNull(),
    mimeType: varchar('mime_type', { length: 128 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    /** Owners/admins and the uploader only (like a private note). Attachments from an offer's thread are. */
    isPrivate: boolean('is_private').notNull().default(false),
    /** pending → extracting → ready | failed. */
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    /** Not claimed again before this — set while the agency's daily reading budget is spent. */
    waitingUntil: timestamp('waiting_until', { withTimezone: true }),
    /** Why it could not be read, in a sentence for the person. */
    error: text('error'),
    /** `text` (a PDF's own text layer), `docx`, `plain` or `vision` (read by the model). */
    extractedVia: varchar('extracted_via', { length: 16 }),
    /** The words, page by page, with a form feed (`\f`) between pages. */
    extractedText: text('extracted_text'),
    pageCount: integer('page_count'),
    extractedAt: timestamp('extracted_at', { withTimezone: true }),
    /** Hidden everywhere; the file is removed after the row. */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /** ADR 0139: a member checked the document (signed, current). Who and when; null: not checked. */
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verifiedBy: uuid('verified_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('document_contact_idx').on(t.contactId, desc(t.createdAt)),
    index('document_listing_idx').on(t.listingId, desc(t.createdAt)),
    index('document_agency_scope_idx').on(t.agencyId, t.scope, desc(t.createdAt)),
    index('document_pending_idx').on(t.status, t.createdAt).where(sql`status in ('pending', 'extracting')`),
    uniqueIndex('document_storage_key_idx').on(t.storageKey),
  ],
);

/**
 * One searchable piece of a document (ADR 0053 §5): its own words and the pages they came from,
 * so an answer can say "page 4". Full-text always; a vector when embeddings are on.
 */
export const documentChunk = pgTable(
  'document_chunk',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    documentId: uuid('document_id')
      .notNull()
      .references(() => document.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    pageFrom: integer('page_from').notNull(),
    pageTo: integer('page_to').notNull(),
    text: text('text').notNull(),
    searchTsv: tsvector('search_tsv').generatedAlwaysAs(sql`to_tsvector('english', coalesce(text, ''))`),
    model: varchar('model', { length: 64 }),
    embedding: vector('embedding', { dimensions: 1024 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('document_chunk_doc_idx').on(t.documentId, t.chunkIndex),
    index('document_chunk_agency_idx').on(t.agencyId),
    index('document_chunk_search_idx').using('gin', t.searchTsv),
    index('document_chunk_vector_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);

// ── Proactive opportunities (docs/adr/0054) ────────────────────────────────

/**
 * Something the platform noticed that one person may want to act on — a client who bought five
 * years ago, an email nobody answered. Found by SQL detectors (opportunities/detectors.ts), one
 * row per (agency, dedupe_key): the key carries what makes it new, so the hourly scan never
 * repeats one and a dismissed one stays dismissed. `facts` are the figures SQL returned.
 */
export const opportunity = pgTable(
  'opportunity',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    /** Who it is for: the assignee whose work it is. */
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** sale_anniversary | cold_contact | unanswered_mail | appraisal_follow_up | repeat_interest */
    kind: varchar('kind', { length: 32 }).notNull(),
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => lead.id, { onDelete: 'set null' }),
    threadId: uuid('thread_id').references(() => mailThread.id, { onDelete: 'cascade' }),
    appointmentId: uuid('appointment_id').references(() => appointment.id, { onDelete: 'set null' }),
    facts: jsonb('facts').notNull().default(sql`'{}'::jsonb`),
    dedupeKey: text('dedupe_key').notNull(),
    /** open → done | dismissed | expired */
    status: varchar('status', { length: 16 }).notNull().default('open'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('opportunity_dedupe_idx').on(t.agencyId, t.dedupeKey),
    index('opportunity_user_open_idx').on(t.userId, t.status, desc(t.createdAt)),
    /** The Control Centre (ADR 0091): an agency's, newest first. */
    index('opportunity_agency_idx').on(t.agencyId, desc(t.createdAt)),
  ],
);

// ── The platform admin console (docs/adr/0049) ─────────────────────────────

/**
 * Who runs the platform rather than an agency (ADR 0049). Not a membership: a
 * platform admin belongs to no agency and every agency rule in can() refuses
 * them. What they get is `platform:read` — the admin console, which reads every
 * agency through a read-only view. Granted and revoked by the
 * `db:platform-admin` script only; no screen writes this table.
 */
export const platformAdmin = pgTable('platform_admin', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every page a platform admin opened (ADR 0049, the user's decision: admins
 * read everything, and every read is recorded). One row per page render:
 * which agency, which member's view (null = the agency as a whole), which
 * area, and the one thing opened in it, if any.
 */
export const platformViewLog = pgTable(
  'platform_view_log',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'cascade' }),
    subjectUserId: uuid('subject_user_id').references(() => user.id, { onDelete: 'set null' }),
    /** `agencies`, `profile`, `leads`, `inbox`, `thread`, `chats`, … — what was on the page. */
    area: varchar('area', { length: 32 }).notNull(),
    /** The one row opened, when the page is one thing (a thread, a contact, a chat). */
    refId: uuid('ref_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('platform_view_log_agency_idx').on(t.agencyId, desc(t.createdAt)),
    index('platform_view_log_admin_idx').on(t.adminUserId, desc(t.createdAt)),
    // The admin's Access log page: every view, newest first.
    index('platform_view_log_created_idx').on(desc(t.createdAt)),
  ],
);

/**
 * The job queue (PLATFORM-PLAN 3.1): background work that must not be lost, run twice or starve another
 * agency. Claimed by the minute tick, a fair share per agency at a time (`claimJobs`); a failure is retried
 * with backoff and, after `max_attempts`, kept as a dead letter (`status = 'dead'`) for the admin to see and
 * replay. `dedupe_key` makes an enqueue idempotent per kind. `lane` orders the work: urgent, send, bulk.
 */
export const job = pgTable(
  'job',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 48 }).notNull(),
    lane: varchar('lane', { length: 12 }).notNull().default('send'),
    payload: jsonb('payload').notNull().default({}),
    dedupeKey: text('dedupe_key'),
    /** queued → running → done, or back to queued (a retry), or dead (the last attempt failed). */
    status: varchar('status', { length: 12 }).notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('job_ready_idx').on(t.lane, t.runAt).where(sql`status = 'queued'`),
    index('job_running_idx').on(t.claimedAt).where(sql`status = 'running'`),
    index('job_dead_idx').on(desc(t.finishedAt)).where(sql`status = 'dead'`),
    index('job_agency_idx').on(t.agencyId, t.status),
    uniqueIndex('job_dedupe_idx').on(t.kind, t.dedupeKey).where(sql`dedupe_key is not null`),
  ],
);

/**
 * Sensitive actions inside an agency (PLATFORM-PLAN 1.20): a member removed, restored or edited, an invite
 * sent, withdrawn or claimed, a listing deleted. Written in the same transaction as the change, by
 * `recordAudit`; read by the agency's owners and admins. The platform admin's own changes and views have
 * their tables (`platform_action`, `platform_view_log`). Field names only in `detail`, never their values.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 32 }).notNull(),
    subjectUserId: uuid('subject_user_id').references(() => user.id, { onDelete: 'set null' }),
    /** The one row acted on, when it is not a person: an invite, a listing. */
    refId: uuid('ref_id'),
    detail: jsonb('detail').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_log_agency_idx').on(t.agencyId, desc(t.createdAt))],
);

/**
 * A member's "Download all my data" (ADR 0104 phase 3): built by the job queue one step at a time, in their scope.
 * `step` is the next step to run, `cursor` the last file id done inside a files step. `objects` is every storage
 * key written (deleted at expiry or on failure); `parts` the zips the member downloads; `counts` rows per CSV.
 */
export const exportJob = pgTable(
  'export_job',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** queued → building → ready → expired, or failed. */
    status: varchar('status', { length: 12 }).notNull().default('queued'),
    step: integer('step').notNull().default(0),
    cursor: text('cursor'),
    objects: jsonb('objects').$type<string[]>().notNull().default([]),
    parts: jsonb('parts').$type<{ key: string; name: string; bytes: number }[]>().notNull().default([]),
    counts: jsonb('counts').$type<Record<string, number>>().notNull().default({}),
    error: text('error'),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('export_job_user_idx').on(t.agencyId, t.userId, desc(t.createdAt)),
    index('export_job_expiry_idx').on(t.expiresAt).where(sql`status = 'ready'`),
  ],
);

/**
 * A code emailed to a member before they may export (ADR 0108). Only `sha256(id:code)` is kept. Valid 10 minutes;
 * 5 wrong tries burn it; a right one sets `verified_at`, which opens a 15-minute export window for that member.
 */
export const exportCode = pgTable(
  'export_code',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('export_code_user_idx').on(t.userId, t.agencyId, desc(t.createdAt)), index('export_code_agency_id_fk_idx').on(t.agencyId)],
);

/**
 * Every change a platform admin made (ADR 0050): suspending or reactivating an agency, its plan and
 * trial, blocking a member, a new owner. Written in the same transaction as the change.
 */
export const platformAction = pgTable(
  'platform_action',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'cascade' }),
    subjectUserId: uuid('subject_user_id').references(() => user.id, { onDelete: 'set null' }),
    /** `agency_suspended`, `agency_reactivated`, `plan_changed`, `member_blocked`, `member_unblocked`, `owner_changed`. */
    action: varchar('action', { length: 32 }).notNull(),
    /** What it was and what it became, and the reason given. */
    detail: jsonb('detail').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('platform_action_agency_idx').on(t.agencyId, desc(t.createdAt))],
);

/**
 * A visitor to the public site who is not signed in (ADR 0111). `id` is the `lah_vid` cookie; the IP is kept only
 * as an HMAC (`ip_hash`), so visitors from one address can be grouped without storing it. `guide_questions` is
 * what the free questions to the property guide are counted on. `user_id` is set when someone signs in on that
 * browser: their anonymous activity is then theirs too.
 */
export const siteVisitor = pgTable(
  'site_visitor',
  {
    id: uuid('id').primaryKey(),
    ipHash: text('ip_hash'),
    guideQuestions: integer('guide_questions').notNull().default(0),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * ADR 0114: how this browser first arrived — the ad's utm_* words, whether it carried a click id (never the id),
     * the landing path and the referring host. Written once, from the page's own URL; zod-checked in core.
     */
    firstTouch: jsonb('first_touch'),
  },
  (t) => [index('site_visitor_last_seen_idx').on(desc(t.lastSeenAt)), index('site_visitor_ip_hash_idx').on(t.ipHash)],
);

/**
 * What visitors to the public site search for and open (ADR 0051), for the
 * platform admin's Users section. Written by `/api/activity`, which the search
 * and listing pages call from the browser after they render — those pages keep
 * no session (apps/web/middleware.ts), so this is where a visitor's identity is
 * learnt, off the page's own path.
 *
 * The user's decision: a signed-in visitor's row names them (`user_id`) and
 * keeps the search's filters (`query`); an anonymous visit names the visitor's
 * cookie (`visitor_id`, ADR 0111) — no filters beyond the place and the channel.
 */
export const siteActivity = pgTable(
  'site_activity',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    /** Signed out only (ADR 0111): the visitor's cookie id. */
    visitorId: uuid('visitor_id').references(() => siteVisitor.id, { onDelete: 'set null' }),
    /** `search` or `listing_view`. */
    kind: varchar('kind', { length: 16 }).notNull(),
    suburb: text('suburb'),
    state: varchar('state', { length: 8 }),
    channel: varchar('channel', { length: 16 }),
    /** On a listing view: the listing, and the agency it belongs to (from the listing, never the browser). */
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'set null' }),
    /** Signed-in searches only: the filters as searched (price, bedrooms, radius…). */
    query: jsonb('query'),
    /**
     * ADR 0114: a `property_view` — an address page (/property/[id]), the seller's lookup. A property, never a listing
     * (#1), and no agency: an address is nobody's.
     */
    propertyId: uuid('property_id').references(() => property.id, { onDelete: 'set null' }),
    /** ADR 0114: a `listing_dwell` — seconds the listing was on screen and visible, 1 to 1800 (a CHECK). */
    dwellSeconds: integer('dwell_seconds'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('site_activity_listing_id_fk_idx').on(t.listingId),
    index('site_activity_property_idx').on(t.propertyId, desc(t.createdAt)).where(sql`${t.propertyId} is not null`),
    index('site_activity_user_idx').on(t.userId, desc(t.createdAt)),
    index('site_activity_created_idx').on(t.createdAt),
    index('site_activity_agency_idx').on(t.agencyId, desc(t.createdAt)),
    // Listing activity's searches by place (V1-PERFORMANCE-PLAN step 7): without it, every agency's page read the
    // whole platform's activity for the period.
    index('site_activity_visitor_idx').on(t.visitorId, desc(t.createdAt)).where(sql`${t.visitorId} is not null`),
    index('site_activity_search_suburb_idx').on(sql`lower(${t.suburb})`, t.createdAt).where(sql`${t.kind} = 'search'`),
  ],
);

/**
 * An email a platform admin sent (ADR 0052): to one agency's owners and admins,
 * one member, one site user, or a whole audience. The recipients are resolved
 * on the server and frozen as rows when it is sent; a cron tick delivers what
 * the request itself did not.
 */
export const platformEmail = pgTable(
  'platform_email',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminUserId: uuid('admin_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** `agency`, `member`, `user`, `all_agencies`, `all_agents`, `all_users`. */
    audience: varchar('audience', { length: 24 }).notNull(),
    agencyId: uuid('agency_id').references(() => agency.id, { onDelete: 'set null' }),
    subjectUserId: uuid('subject_user_id').references(() => user.id, { onDelete: 'set null' }),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    recipients: integer('recipients').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('platform_email_created_idx').on(desc(t.createdAt))],
);

/** One person an admin email went to, and what happened to it. */
export const platformEmailRecipient = pgTable(
  'platform_email_recipient',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    emailId: uuid('email_id')
      .notNull()
      .references(() => platformEmail.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    name: text('name'),
    /** `queued`, `sent`, `failed`. */
    status: varchar('status', { length: 12 }).notNull().default('queued'),
    error: text('error'),
    providerId: text('provider_id'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('platform_email_recipient_email_idx').on(t.emailId, t.status),
    index('platform_email_recipient_queued_idx').on(t.status, t.createdAt),
  ],
);

export type ListingAgent = typeof listingAgent.$inferSelect;
export type AgentProfile = typeof agentProfile.$inferSelect;
export type SearchSchedule = typeof searchSchedule.$inferSelect;
export type ScheduleRun = typeof scheduleRun.$inferSelect;
export type ChatThread = typeof chatThread.$inferSelect;
export type ChatMessage = typeof chatMessage.$inferSelect;
export type AgentInvite = typeof agentInvite.$inferSelect;
export type Lead = typeof lead.$inferSelect;
export type MailThread = typeof mailThread.$inferSelect;
export type MailMessage = typeof mailMessage.$inferSelect;
export type Contact = typeof contact.$inferSelect;
export type ContactRole = typeof contactRole.$inferSelect;
export type ContactProperty = typeof contactProperty.$inferSelect;
export type Note = typeof note.$inferSelect;
export type Activity = typeof activity.$inferSelect;
export type Appointment = typeof appointment.$inferSelect;
export type Notification = typeof notification.$inferSelect;
export type IntegrationAccount = typeof integrationAccount.$inferSelect;
export type Skill = typeof skill.$inferSelect;
export type AgentSkill = typeof agentSkill.$inferSelect;
export type SkillRun = typeof skillRun.$inferSelect;
export type SkillSwitch = typeof skillSwitch.$inferSelect;
export type ConsumerSkillSwitch = typeof consumerSkillSwitch.$inferSelect;
export type ListingPriceChange = typeof listingPriceChange.$inferSelect;
export type PropertyWatch = typeof propertyWatch.$inferSelect;
export type PropertyWatchEvent = typeof propertyWatchEvent.$inferSelect;
export type BuyerProfile = typeof buyerProfile.$inferSelect;
export type SuburbCensus = typeof suburbCensus.$inferSelect;
export type InspectionNote = typeof inspectionNote.$inferSelect;
export type InspectionPhoto = typeof inspectionPhoto.$inferSelect;
export type DiscoveryHidden = typeof discoveryHidden.$inferSelect;
export type BuyerAutomation = typeof buyerAutomation.$inferSelect;
export type AutomationEvent = typeof automationEvent.$inferSelect;
export type GuideMessage = typeof guideMessage.$inferSelect;
export type Deal = typeof deal.$inferSelect;
export type DealCondition = typeof dealCondition.$inferSelect;
export type DealEvent = typeof dealEvent.$inferSelect;
export type EmailTemplate = typeof emailTemplate.$inferSelect;
export type EmailBatch = typeof emailBatch.$inferSelect;
export type EmailBatchRecipient = typeof emailBatchRecipient.$inferSelect;
export type ContactFilter = typeof contactFilter.$inferSelect;
export type AssistantConversation = typeof assistantConversation.$inferSelect;
export type AssistantTurn = typeof assistantTurn.$inferSelect;
export type ProposedAction = typeof proposedAction.$inferSelect;
export type Dashboard = typeof dashboard.$inferSelect;
export type ListingImport = typeof listingImport.$inferSelect;
export type ListingImportRow = typeof listingImportRow.$inferSelect;
/**
 * ADR 0115: a Facebook Page, or the Instagram professional account linked to one, that an agency connected so its
 * own messages and comments reach the console. One agency per page (a page connected twice would split its inbox).
 * The Page access token is encrypted like every integration token (ADR 0020), slot `page_token` on this row's id.
 */
export const socialPage = pgTable(
  'social_page',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    integrationAccountId: uuid('integration_account_id').references(() => integrationAccount.id, { onDelete: 'set null' }),
    /** `facebook`, `instagram` or `linkedin` (a Company Page) — a CHECK. */
    platform: varchar('platform', { length: 16 }).notNull(),
    /** ADR 0118: a person's own Page (posting only, never the inbox); null = the agency's. */
    ownerUserId: uuid('owner_user_id').references(() => user.id, { onDelete: 'cascade' }),
    /** The Page id, or the Instagram account id. */
    externalId: text('external_id').notNull(),
    /** For Instagram: the Page it is linked to (its token is that Page's). */
    parentExternalId: text('parent_external_id'),
    name: text('name').notNull(),
    pageTokenEnc: text('page_token_enc'),
    connectedBy: uuid('connected_by').references(() => user.id, { onDelete: 'set null' }),
    /** When Meta confirmed the webhook subscription (Facebook); Instagram's is the app's own setting. */
    subscribedAt: timestamp('subscribed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // One agency owns a Page for the inbox (webhooks route by it); a person may also post to the same Page as theirs.
    uniqueIndex('social_page_external_idx').on(t.platform, t.externalId).where(sql`${t.ownerUserId} is null`),
    uniqueIndex('social_page_owner_external_idx').on(t.ownerUserId, t.platform, t.externalId).where(sql`${t.ownerUserId} is not null`),
    index('social_page_agency_idx').on(t.agencyId),
  ],
);

/**
 * ADR 0115: someone who wrote to an agency's page — Meta's page-scoped id and the name it showed. Linked to a contact
 * only by a person in the console (never by a matching name: an alert must not name a stranger).
 */
export const socialIdentity = pgTable(
  'social_identity',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    platform: varchar('platform', { length: 16 }).notNull(),
    externalUserId: text('external_user_id').notNull(),
    displayName: text('display_name'),
    contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
    linkedBy: uuid('linked_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('social_identity_external_idx').on(t.agencyId, t.platform, t.externalUserId),
    index('social_identity_contact_idx').on(t.contactId).where(sql`${t.contactId} is not null`),
  ],
);

/**
 * ADR 0115: a message to, or a comment on, an agency's page — what the person wrote, never what the page wrote. `intent`
 * is the model's label (selling, buying, renting, other; ADR 0078's pattern): a word, never a number (#4).
 */
export const socialMessage = pgTable(
  'social_message',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    socialPageId: uuid('social_page_id').notNull().references(() => socialPage.id, { onDelete: 'cascade' }),
    identityId: uuid('identity_id').notNull().references(() => socialIdentity.id, { onDelete: 'cascade' }),
    platform: varchar('platform', { length: 16 }).notNull(),
    /** `dm` or `comment` (a CHECK). */
    kind: varchar('kind', { length: 8 }).notNull(),
    /** Meta's id for the message or comment: a retried webhook is the same row. */
    externalId: text('external_id').notNull(),
    text: text('text').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull(),
    /** `selling` | `buying` | `renting` | `other` (a CHECK); null until understood. */
    intent: varchar('intent', { length: 8 }),
    /** done, not_sure, off, budget, failed — as lead.ai_status. */
    intentStatus: varchar('intent_status', { length: 10 }),
    /** The claim's time while it is being understood, then when it was. */
    intentAt: timestamp('intent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('social_message_external_idx').on(t.platform, t.externalId),
    index('social_message_agency_idx').on(t.agencyId, desc(t.sentAt)),
    index('social_message_identity_idx').on(t.identityId, desc(t.sentAt)),
    index('social_message_pending_idx').on(t.createdAt).where(sql`${t.intentStatus} is null`),
  ],
);

/**
 * ADR 0135: what the agency answered a sender from the Communication Centre — kept apart from `social_message`, which means
 * "what the person wrote" to the intent job, the leads board and the morning brief. Written `queued` before the call to
 * Meta, then `sent` with Meta's id or `failed` with why (the SMS pattern).
 */
export const socialReply = pgTable(
  'social_reply',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    socialPageId: uuid('social_page_id').notNull().references(() => socialPage.id, { onDelete: 'cascade' }),
    identityId: uuid('identity_id').notNull().references(() => socialIdentity.id, { onDelete: 'cascade' }),
    /** The comment answered, for a comment reply; null for a DM. */
    inReplyTo: uuid('in_reply_to').references(() => socialMessage.id, { onDelete: 'set null' }),
    /** `dm` or `comment` (a CHECK). */
    kind: varchar('kind', { length: 8 }).notNull(),
    text: text('text').notNull(),
    /** `queued` | `sent` | `failed` (a CHECK). */
    status: varchar('status', { length: 8 }).notNull().default('queued'),
    error: text('error'),
    /** Meta's message or comment id, once sent. */
    externalId: text('external_id'),
    sentBy: uuid('sent_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('social_reply_identity_idx').on(t.identityId, desc(t.createdAt)),
    index('social_reply_agency_idx').on(t.agencyId, desc(t.createdAt)),
    index('social_reply_page_idx').on(t.socialPageId),
    index('social_reply_sent_by_idx').on(t.sentBy),
  ],
);

/** ADR 0135: when this person last opened a sender's conversation — unread is per person, as `mail_read` and `sms_read`. */
export const socialRead = pgTable(
  'social_read',
  {
    identityId: uuid('identity_id').notNull().references(() => socialIdentity.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.identityId, t.userId] }), index('social_read_user_idx').on(t.userId), index('social_read_agency_idx').on(t.agencyId)],
);

/**
 * ADR 0116: where an agency's consenting contacts' leads are sent, hashed, for its own ads. `meta_capi`: Meta's
 * Conversions API — the agency's dataset (pixel) id and its own system-user token (encrypted, slot `access_token` on
 * this row). One per agency per kind.
 */
export const adDestination = pgTable(
  'ad_destination',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 24 }).notNull(),
    datasetId: text('dataset_id').notNull(),
    tokenEnc: text('token_enc').notNull(),
    /** Meta's Test Events code: events show in Events Manager → Test events and do not count. */
    testEventCode: text('test_event_code'),
    enabled: boolean('enabled').notNull().default(true),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [uniqueIndex('ad_destination_agency_kind_idx').on(t.agencyId, t.kind)],
);

/** ADR 0116: one lead sent (or refused) to one destination — so it is sent once, and the admin sees what failed. */
export const adEvent = pgTable(
  'ad_event',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    destinationId: uuid('destination_id').notNull().references(() => adDestination.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id').notNull().references(() => lead.id, { onDelete: 'cascade' }),
    /** `sent` or `refused` (a CHECK). */
    status: varchar('status', { length: 8 }).notNull(),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('ad_event_destination_lead_idx').on(t.destinationId, t.leadId), index('ad_event_agency_idx').on(t.agencyId, desc(t.createdAt))],
);

/** ADR 0117: one photo or video of a social post, in the private `social-media` bucket. A key, never a URL. */
export type SocialPostMedia = { key: string; kind: 'image' | 'video'; contentType: string; bytes: number };

/**
 * ADR 0117: a post to the agency's or a person's own social accounts. Written by a person or drafted by the AI; it
 * leaves the platform only after a person presses Publish now or Schedule (`approved_at`, a CHECK: no non-draft post
 * without it). `owner_type` `agency` when it goes to any of the agency's accounts (owners and admins), else `user`.
 */
export const socialPost = pgTable(
  'social_post',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    /** `agency` | `user` (a CHECK). */
    ownerType: varchar('owner_type', { length: 8 }).notNull(),
    createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
    caption: text('caption').notNull().default(''),
    media: jsonb('media').$type<SocialPostMedia[]>().notNull().default([]),
    /** The listing it is about, when there is one (the AI draft reads its facts from SQL). */
    listingId: uuid('listing_id').references(() => listing.id, { onDelete: 'set null' }),
    /** The caption was written by the AI: shown as a label until a person publishes it. */
    aiDrafted: boolean('ai_drafted').notNull().default(false),
    /** `draft` | `scheduled` | `publishing` | `published` | `failed` (a CHECK). */
    status: varchar('status', { length: 12 }).notNull().default('draft'),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    approvedBy: uuid('approved_by').references(() => user.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('social_post_agency_idx').on(t.agencyId, desc(t.createdAt)),
    index('social_post_due_idx').on(t.scheduledFor).where(sql`${t.status} = 'scheduled'`),
    index('social_post_listing_idx').on(t.listingId).where(sql`${t.listingId} is not null`),
  ],
);

/**
 * ADR 0117: one account a post goes to. Facebook and Instagram through the agency's `social_page`, LinkedIn and
 * TikTok through an `integration_account`. `state` is the platform's progress (a container, upload parts, a publish
 * id) so a long upload or a slow check spans ticks; `next_check_at` is when the worker looks again (also its lease).
 */
export const socialPostTarget = pgTable(
  'social_post_target',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    postId: uuid('post_id').notNull().references(() => socialPost.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id').notNull().references(() => agency.id, { onDelete: 'cascade' }),
    /** `facebook` | `instagram` | `linkedin` | `tiktok` (a CHECK). */
    platform: varchar('platform', { length: 16 }).notNull(),
    socialPageId: uuid('social_page_id').references(() => socialPage.id, { onDelete: 'set null' }),
    integrationAccountId: uuid('integration_account_id').references(() => integrationAccount.id, { onDelete: 'set null' }),
    /** What the person chose for this platform (TikTok: privacy, comments, disclosure). */
    options: jsonb('options').$type<Record<string, unknown>>().notNull().default({}),
    /** `pending` | `processing` | `published` | `failed` (a CHECK). */
    status: varchar('status', { length: 12 }).notNull().default('pending'),
    state: jsonb('state').$type<Record<string, unknown>>().notNull().default({}),
    externalPostId: text('external_post_id'),
    url: text('url'),
    attempts: integer('attempts').notNull().default(0),
    nextCheckAt: timestamp('next_check_at', { withTimezone: true }),
    lastError: text('last_error'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('social_post_target_agency_id_fk_idx').on(t.agencyId),
    index('social_post_target_post_idx').on(t.postId),
    index('social_post_target_due_idx').on(t.nextCheckAt).where(sql`${t.status} in ('pending', 'processing')`),
    index('social_post_target_page_idx').on(t.socialPageId).where(sql`${t.socialPageId} is not null`),
    index('social_post_target_account_idx').on(t.integrationAccountId).where(sql`${t.integrationAccountId} is not null`),
  ],
);

export type AgencyGooglePlace = typeof agencyGooglePlace.$inferSelect;
export type SearchEmbedding = typeof searchEmbedding.$inferSelect;
export type Document = typeof document.$inferSelect;
export type DocumentChunk = typeof documentChunk.$inferSelect;
/**
 * A review of an agent or an agency on this site (ADR 0128). `agency_id` is always set: on a review of an agent it is the
 * agent's agency when the review was written, so it stays with that agency. Stars 1-5 and comment length are CHECKs in
 * migration 0124. Hidden only by a platform admin, with a reason; the agency can reply once, never hide or edit.
 */
export const review = pgTable(
  'review',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    authorId: uuid('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agency.id, { onDelete: 'cascade' }),
    agentUserId: uuid('agent_user_id').references(() => user.id, { onDelete: 'cascade' }),
    stars: integer('stars').notNull(),
    comment: text('comment').notNull().default(''),
    reply: text('reply'),
    repliedBy: uuid('replied_by').references(() => user.id, { onDelete: 'set null' }),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
    hiddenBy: uuid('hidden_by').references(() => user.id, { onDelete: 'set null' }),
    hiddenReason: text('hidden_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('review_author_agent_uq').on(t.authorId, t.agentUserId).where(sql`${t.agentUserId} is not null`),
    uniqueIndex('review_author_agency_uq').on(t.authorId, t.agencyId).where(sql`${t.agentUserId} is null`),
    index('review_agency_idx').on(t.agencyId, t.createdAt),
    index('review_agent_idx').on(t.agentUserId, t.createdAt).where(sql`${t.agentUserId} is not null`),
    // Foreign keys Postgres does not index on its own: a user's deletion cascades or nulls through these.
    index('review_author_idx').on(t.authorId),
    index('review_replied_by_idx').on(t.repliedBy).where(sql`${t.repliedBy} is not null`),
    index('review_hidden_by_idx').on(t.hiddenBy).where(sql`${t.hiddenBy} is not null`),
  ],
);

/** Somebody signed in saying a review breaks the rules (ADR 0128). Once per person per review. */
export const reviewReport = pgTable(
  'review_report',
  {
    id: uuid('id').primaryKey().default(sql`uuid_v7()`),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => review.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('review_report_once_uq').on(t.reviewId, t.reporterId), index('review_report_reporter_idx').on(t.reporterId)],
);

/** ADR 0147: the three ad slots beside /search and /sold results, set by a platform admin. No live row = placeholder. */
export const siteAd = pgTable('site_ad', {
  slot: integer('slot').primaryKey(),
  /** A media key (`ads/…`), never a URL. */
  imageKey: text('image_key'),
  linkUrl: text('link_url'),
  alt: text('alt').notNull().default(''),
  live: boolean('live').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type SiteAd = typeof siteAd.$inferSelect;
export type Opportunity = typeof opportunity.$inferSelect;
export type Review = typeof review.$inferSelect;
export type SocialPage = typeof socialPage.$inferSelect;
export type SocialMessage = typeof socialMessage.$inferSelect;
export type SocialPost = typeof socialPost.$inferSelect;
export type SocialPostTarget = typeof socialPostTarget.$inferSelect;
