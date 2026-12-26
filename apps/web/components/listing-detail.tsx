import type { ReactNode } from 'react';
import Image from 'next/image';
import type { ListingPageListing, PublicAgentCard, PublicInspection } from '@repo/core/listings';
import { clockTime, dayWord, dollars, isLandType, landLabel, longDate, priceLabel, type ListingLook } from '@repo/core/listings/format';
import { propertyTypeLabel } from '@repo/core/listings/schema';
import { buildMeetingIcs } from '@repo/core/appointments';
import { mediaUrl } from '@repo/core/media/url';
import { Icon, type IconName } from './icons';
import { initials, stripStyle } from './result-row';
import { AddToDay, PlanLink } from './add-to-day';
import { HideIfSkillOff } from './hide-if-skill-off';
import { EnquiryForm } from './enquiry-form';
import { ShortlistHeart } from './shortlist-heart';
import { RevealPhone } from './listing-detail-client';
import { OfferLink } from './private-offer-form';
import type { Rating } from '@repo/core/site-reviews';

/**
 * The listing page's own sections, drawn to the Stitch screens of "REAL AI USER PROJECT" (DETAIL-PAGES-PLAN step 2):
 * flat sections ruled off from each other, 15px bold headings, the dark "Add to plan" buttons, the agency card.
 * Server Components; the few interactive bits are in listing-detail-client.tsx. Every figure here is a column.
 */

/** "tomorrow 9:00 am", "Saturday 9:00 am", or "19 Jan 9:00 am" past the coming week. */
export function whenPhrase(at: Date, now: Date, timeZone: string): string {
  const day = dayWord(at, now, timeZone);
  const date = day
    ? day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : day
    : new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone }).format(at);
  return `${date} ${clockTime(at, timeZone)}`;
}

/** A section of the page body: a rule above it, its heading, then whatever it holds. */
export function DetailSection({ id, title, note, children, first = false }: { id?: string; title: ReactNode; note?: ReactNode; children: ReactNode; first?: boolean }) {
  return (
    <section id={id} className={`scroll-mt-[calc(var(--frame-bar)+1.5rem)] ${first ? '' : 'border-t border-line pt-4'}`}>
      <h2 className="m-0 text-[15px] font-bold text-ink">{title}</h2>
      {note ? <p className="mt-1 text-body-sm text-ink-soft">{note}</p> : null}
      {children}
    </section>
  );
}

/** Beds, baths, cars and the type, as the hero's one line. A plot leads with its land size and has no rooms. */
export function FactsLine({ listing, look }: { listing: ListingPageListing; look: ListingLook }) {
  const land = landLabel(listing.landAreaSqm);
  const plot = isLandType(listing.propertyType);
  const fact = (icon: IconName, value: string, label: string) => (
    <span className="inline-flex items-center gap-1" title={label}>
      <Icon name={icon} className="size-[15px]" />
      <span className="sr-only">{label}: </span>
      {value}
    </span>
  );
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-body-sm text-ink-soft">
      {look === 'build' && land ? fact('ruler', land, 'Land size') : null}
      {!plot && listing.bedrooms !== null ? fact('bed', String(listing.bedrooms), 'Bedrooms') : null}
      {!plot && listing.bathrooms !== null ? fact('bath', String(listing.bathrooms), 'Bathrooms') : null}
      {!plot && listing.carSpaces !== null ? fact('car', String(listing.carSpaces), 'Car spaces') : null}
      {listing.propertyType ? <span>• {propertyTypeLabel(listing.propertyType)}</span> : null}
    </div>
  );
}

/** The price and what qualifies it, by look. A sold home shows what it sold for and when, as the agency recorded it. */
export function PriceBlock({ listing, look, timeZone, now, lastSale = false }: { listing: ListingPageListing; look: ListingLook; timeZone: string; now: Date; lastSale?: boolean }) {
  const chip = (body: ReactNode) => (
    <span className="inline-flex items-center rounded-sm bg-sunken px-2 py-0.5 text-[10px] text-ink-soft">{body}</span>
  );
  const chips: ReactNode[] = [];
  let price = priceLabel(listing);
  if (look === 'sold') {
    price = listing.soldPrice !== null ? dollars(listing.soldPrice) : 'Sold';
    if (listing.soldDate) chips.push(chip(`${lastSale ? 'Last sold' : 'Sold'} on ${longDate(listing.soldDate, timeZone)}`));
  } else if (look === 'rent') {
    if (listing.availableFrom) {
      chips.push(chip(listing.availableFrom > now ? `Available from ${longDate(listing.availableFrom, timeZone)}` : 'Available now'));
    }
  } else if (listing.auctionAt && listing.auctionEstimate !== null) {
    // ADR 0124 (amended): the reserve price the agency set, the seller's minimum.
    chips.push(chip(<>Property reserve price: <strong className="ml-1 font-semibold text-ink">{dollars(listing.auctionEstimate)}</strong></>));
  }
  return (
    <div className="mt-4">
      <p data-testid="listing-price" className="m-0 text-title-sm font-bold text-ink">{price}</p>
      {chips.length ? <div className="mt-2 flex flex-col items-start gap-1.5">{chips.map((c, i) => <span key={i}>{c}</span>)}</div> : null}
    </div>
  );
}

/** The agency's strip: its colour when it set one, else the design's yellow; its logo, or a mark and its name. */
export function AgencyBar({ listing, size }: { listing: ListingPageListing; size: 'hero' | 'card' }) {
  const style = stripStyle(listing.agencyColor) ?? { backgroundColor: '#FFE512', color: '#111827' };
  const h = size === 'hero' ? 'h-10' : 'h-8';
  return (
    <div style={style} className={`${h} flex items-center justify-center gap-2 px-4`}>
      {listing.agencyLogoUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element -- an agency's own logo link, any host; next/image refuses unknown hosts */
        <img src={listing.agencyLogoUrl} alt={listing.agencyName} className={size === 'hero' ? 'max-h-6' : 'max-h-5'} />
      ) : (
        <>
          <span aria-hidden className={`shrink-0 rounded-[2px] bg-white ${size === 'hero' ? 'size-4' : 'size-3.5'}`} />
          <span className={`truncate font-extrabold italic tracking-tight ${size === 'hero' ? 'text-[16px]' : 'text-[14px]'}`}>{listing.agencyName}</span>
        </>
      )}
    </div>
  );
}

/** One agent in the agency card: photo, name, number on a click. */
function AgentLine({ agent, rating }: { agent: PublicAgentCard; rating: Rating | undefined }) {
  const photo = mediaUrl(agent.photoKey);
  return (
    <li className="flex items-center gap-3">
      {photo ? (
        <Image src={photo} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full object-cover" />
      ) : agent.photoUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element -- a pasted link on an arbitrary host, as AgentPanel */
        <img src={agent.photoUrl} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full object-cover" />
      ) : (
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-body-sm font-semibold text-canvas">
          {initials(agent.name)}
        </span>
      )}
      <div className="min-w-0">
        <p className="m-0 truncate text-body-sm font-semibold text-info">
          {agent.profileSlug ? <a href={`/agent/${agent.profileSlug}`} className="text-info hover:underline">{agent.name}</a> : agent.name}
        </p>
        {/* As the design: "★ 5.0 • 5 reviews", and 0 until this site has a review for the agent. */}
        <p className="m-0 inline-flex items-center gap-1 text-label-sm text-ink-soft" data-testid="stars">
          <span aria-hidden className="text-[#F59E0B]">★</span>
          {(rating?.stars ?? 0).toFixed(1)} • {rating?.count ?? 0} {rating?.count === 1 ? 'review' : 'reviews'}
        </p>
        {agent.phone ? <RevealPhone phone={agent.phone} name={agent.name} /> : null}
      </div>
    </li>
  );
}

/** The right-hand card: the agency, its office, its people, and the two things to do. */
export function AgencyCard({ listing, agents, look, save, ratings, offer = false }: { listing: ListingPageListing; agents: PublicAgentCard[]; look: ListingLook; save: ReactNode; ratings?: Map<string, Rating>; offer?: boolean }) {
  return (
    <div data-testid="agency-card" className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
      <AgencyBar listing={listing} size="card" />
      <div className="p-4">
        <p className="m-0 text-body-sm font-semibold text-info">
          <a href={`/agency/${listing.agencySlug}`} className="text-info hover:underline">{listing.officeName ? `${listing.agencyName} - ${listing.officeName}` : listing.agencyName}</a>
        </p>
        <p className="mt-0.5 text-[10px] leading-snug text-ink-soft">{listing.officeAddress || 'Address not added yet'}</p>
        {agents.length ? <ul className="m-0 mt-4 grid list-none gap-4 p-0">{agents.map((a) => <AgentLine key={`${a.name}-${a.phone}`} agent={a} rating={ratings?.get(a.userId)} />)}</ul> : null}
        <div className="mt-5 flex flex-col gap-2">
          {offer ? (
            <OfferLink className="block w-full rounded-lg bg-brand py-2.5 text-center text-body-sm font-semibold text-brand-ink transition-colors hover:bg-brand-deep">
              Make an offer
            </OfferLink>
          ) : (
            <a href="#enquire" className="block w-full rounded-lg bg-brand py-2.5 text-center text-body-sm font-semibold text-brand-ink transition-colors hover:bg-brand-deep">
              {look === 'sold' ? 'Ask about a similar home' : 'Get in touch'}
            </a>
          )}
          {save}
        </div>
      </div>
    </div>
  );
}

/** "Tomorrow" over "Saturday 19 December" over the times, as each row of the design's inspection and auction cards. */
function DateStack({ at, now, timeZone, line }: { at: Date; now: Date; timeZone: string; line: string }) {
  // Only Today / Tomorrow sit above the date: a weekday there would just repeat the line under it.
  const word = dayWord(at, now, timeZone);
  const day = word === 'Today' || word === 'Tomorrow' ? word : null;
  const date = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(at);
  return (
    <div>
      {day ? <p className="m-0 text-body-sm font-semibold text-ink">{day}</p> : null}
      <p className={`m-0 text-body-sm ${day ? 'text-ink-soft' : 'font-semibold text-ink'}`}>{date}</p>
      <p className="m-0 text-label-sm text-ink-faint">{line}</p>
    </div>
  );
}


/**
 * The inspection times, each with "Add to plan" (the Inspection AI day, ADR 0080 C6), then a request for another time,
 * which goes to the agency as an enquiry. Private times are shown but not plannable, as before.
 */
export function InspectionTimes({ listing, inspections, street, now, timeZone }: { listing: ListingPageListing; inspections: PublicInspection[]; street: string; now: Date; timeZone: string }) {
  const times = inspections.filter((i) => i.kind !== 'auction');
  return (
    <DetailSection id="inspections" title={`${street} inspections`} note={times.length ? 'Get notified of changes and cancellations by adding an inspection to your plan.' : 'No inspection times are set yet.'}>
      <div className="mt-3 divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-card shadow-card">
        {times.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <DateStack
              at={i.startsAt}
              now={now}
              timeZone={timeZone}
              line={`${i.kind === 'private' ? 'By appointment' : 'From'} ${clockTime(i.startsAt, timeZone).replace(/ [ap]m$/, '')}–${clockTime(i.endsAt, timeZone)}`}
            />
            {i.kind === 'open' ? (
              <HideIfSkillOff skill="inspection_planner">
                <AddToDay listingId={listing.id} sessionId={i.id} look="plan" />
              </HideIfSkillOff>
            ) : null}
          </div>
        ))}
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 hover:bg-sunken [&::-webkit-details-marker]:hidden">
            <span>
              <span className="block text-body-sm font-semibold text-ink">{times.length ? 'None of these times suit?' : 'Want to see it?'}</span>
              <span className="block text-label-sm text-ink-faint">Request an inspection</span>
            </span>
            <Icon name="chevronDown" className="size-[18px] text-ink-faint transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-line-subtle p-4">
            <EnquiryForm
              id="request-inspection"
              title="Request an inspection"
              listingId={listing.id}
              agencyName={listing.agencyName}
              initialMessage="I'd like to inspect this property. These days and times suit me: "
            />
          </div>
        </details>
      </div>
      <HideIfSkillOff skill="inspection_planner">
        <p className="mt-3 text-center">
          <PlanLink className="text-body-sm font-semibold text-ink hover:underline" />
        </p>
      </HideIfSkillOff>
    </DetailSection>
  );
}

/**
 * The auction still to come. "Add auction to plan" saves the home, which is what puts it in Property Hub → Auctions
 * (ADR 0126); the open-home plan holds open homes only (ADR 0080). The calendar file is built on the page: its time is public.
 */
export function AuctionBlock({ listing, at, now, timeZone, url }: { listing: ListingPageListing; at: Date; now: Date; timeZone: string; url: string }) {
  const ics = buildMeetingIcs({
    appointmentId: `auction-${listing.id}`,
    sequence: 0,
    status: 'CONFIRMED',
    title: `Auction: ${listing.address}`,
    description: `Auction of ${listing.address} by ${listing.agencyName}. Check the listing for any change.`,
    location: listing.address,
    url,
    startsAt: at,
    // An auction has a start, not an end; an hour holds the time in a calendar.
    endsAt: new Date(at.getTime() + 3_600_000),
    now,
  });
  return (
    <DetailSection id="auction" title="Attend the auction">
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-4 shadow-card">
        <DateStack at={at} now={now} timeZone={timeZone} line={`Starts ${clockTime(at, timeZone)}`} />
        <ShortlistHeart listingId={listing.id} look="auction" address={listing.address} />
      </div>
      <p className="mt-2 text-label-sm text-ink-faint">
        In your plan it shows under Property Hub → Auctions.{' '}
        <a href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`} download="auction.ics" className="font-medium text-info hover:underline">
          Add to calendar
        </a>
      </p>
    </DetailSection>
  );
}

/** What the ad states about the place, beyond the rooms: sizes and whether it is new. Nothing when it states none. */
export function FeaturesSection({ listing }: { listing: ListingPageListing }) {
  const rows: [IconName, string][] = [];
  const land = landLabel(listing.landAreaSqm);
  if (land) rows.push(['ruler', `Land size: ${land}`]);
  const building = landLabel(listing.buildingAreaSqm);
  if (building) rows.push(['home', `Building size: ${building}`]);
  if (listing.carSpaces !== null && !isLandType(listing.propertyType)) rows.push(['car', `Car spaces: ${listing.carSpaces}`]);
  if (listing.isNewBuild) rows.push(['verified', 'New home, house-and-land or off the plan']);
  if (!rows.length) return null;
  return (
    <DetailSection id="features" title="Property features">
      <ul className="m-0 mt-3 grid list-none gap-2 p-0">
        {rows.map(([icon, text]) => (
          <li key={text} className="flex items-center gap-2.5 text-body-md text-ink">
            <Icon name={icon} className="size-[18px] text-ink-soft" />
            {text}
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}
