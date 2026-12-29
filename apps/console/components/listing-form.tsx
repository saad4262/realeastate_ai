'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { UNSAVED_MESSAGE, useUnsavedGuard } from './use-unsaved-guard';
// The schema entry, not the package barrel: the barrel reaches the database
// client, and this is a client component.
import {
  AU_STATES,
  createListingInputSchema,
  createPastSaleInputSchema,
  landInputValue,
  landSqm,
  PROPERTY_TYPES,
  propertyTypeLabel,
  listingFieldErrors,
  soldDetailsSchema,
  updateListingInputSchema,
  updateSoldListingInputSchema,
  type LandUnit,
  type ListingChannel,
  type ListingFieldErrors,
  type ListingForEdit,
} from '@repo/core/listings/schema';
import type { ResolvedPlace } from '@repo/core/geo/schema';
import { createListingAction, recordPastSaleAction, updateListingAction } from '@/lib/listing-actions';
import { AddressAutocomplete } from '@/components/address-autocomplete';
import { PinField } from '@/components/pin-field';
import {
  PendingListingPhotos,
  uploadListingPhoto,
  type PendingPhoto,
} from '@/components/photo-uploader';
import { useToast } from '@/components/toast';
import styles from './listing-form.module.css';

/**
 * ADR 0127: what the agent is listing. Land is a sale whose type is land or acreage, not a new column,
 * so a sold plot and the Build tab both read the facts already stored.
 *
 * ADR 0138 (amended 2026-12-27): "Already sold" records a past sale — a sale (`channel` sale, a home or a plot)
 * written and turned `sold` in one step by recordPastSale, with its price and date. Only when adding: a live
 * listing is marked sold from All Listings, and an existing listing's kind is what it was saved as.
 */
type ListingKind = 'buy' | 'rent' | 'land' | 'sold';
const KINDS: { id: ListingKind; label: string; hint: string }[] = [
  { id: 'buy', label: 'Buy', hint: 'A home for sale' },
  { id: 'rent', label: 'Rent', hint: 'A home for rent' },
  { id: 'land', label: 'Land', hint: 'A plot for sale' },
  { id: 'sold', label: 'Already sold', hint: 'A past sale, for the record' },
];
const LAND_TYPES = ['land', 'acreage'] as const;

function kindOf(initial: ListingForEdit | null): ListingKind {
  if (initial?.listing.channel === 'rent') return 'rent';
  const type = initial?.property.propertyType?.toLowerCase();
  return type === 'land' || type === 'acreage' ? 'land' : 'buy';
}

/** "3/12 Smith Street, Richmond" — the headline of a past sale that kept none (the CSV import's rule). */
function addressHeadline(a: { unit: string; streetNumber: string; street: string; suburb: string }): string {
  const street = [a.streetNumber, a.street].map((x) => x.trim()).filter(Boolean).join(' ');
  const line = a.unit.trim() && street ? `${a.unit.trim()}/${street}` : street;
  return [line, a.suburb.trim()].filter(Boolean).join(', ');
}

/** Blank strings must not reach the schema as "" where a number is expected. */
/** A textarea of features, one per line, blanks dropped. Commas stay: "Zoned heating, cooling" is one feature. */
function lines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function opt(value: string): string | undefined {
  const v = value.trim();
  return v === '' ? undefined : v;
}

/**
 * The address half of the form, which the autocomplete writes into.
 *
 * Held as state rather than read off the DOM because picking a suggestion has
 * to fill six fields at once, and coordinates have no input of their own.
 */
type AddressState = {
  unit: string;
  streetNumber: string;
  street: string;
  suburb: string;
  state: string;
  postcode: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  /** The geocoder's own line for the pin, shown back so a wrong pin is visible. */
  formattedAddress: string | null;
  /** Who put the pin there. 'manual' outranks the geocoder and is never moved. */
  pinSource: 'google' | 'manual' | null;
};

const BLANK_ADDRESS: AddressState = {
  unit: '',
  streetNumber: '',
  street: '',
  suburb: '',
  state: 'NSW',
  postcode: '',
  latitude: null,
  longitude: null,
  placeId: null,
  pinSource: null,
  formattedAddress: null,
};

function addressFrom(initial: ListingForEdit | null): AddressState {
  if (!initial) return BLANK_ADDRESS;
  const p = initial.property;
  return {
    unit: p.unit ?? '',
    streetNumber: p.streetNumber ?? '',
    street: p.street ?? '',
    suburb: p.suburb,
    state: p.state,
    postcode: p.postcode,
    latitude: p.latitude,
    longitude: p.longitude,
    placeId: p.placeId,
    pinSource: p.geocodeSource === 'manual' ? 'manual' : p.geocodeSource ? 'google' : null,
    formattedAddress: p.formattedAddress,
  };
}

/**
 * One form, both surfaces, both modes.
 *
 * The agency console and the agent desk post the same contract to the same
 * pair of actions; the only difference is where they land afterwards.
 * Duplicating this per route group is how the two drift apart, and a create
 * form and an edit form that are separate components is how a field ends up
 * saveable in one and not the other.
 */
export function ListingForm({
  backHref,
  initial = null,
}: {
  backHref: string;
  /** Present means edit. Absent means create. */
  initial?: ListingForEdit | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const editing = initial !== null;

  const [kind, setKind] = useState<ListingKind>(() => kindOf(initial));
  const channel: ListingChannel = kind === 'rent' ? 'rent' : 'sale';
  const isLand = kind === 'land';
  const isSold = kind === 'sold';
  const initialType = initial?.property.propertyType?.toLowerCase() ?? '';
  const [address, setAddress] = useState<AddressState>(() => addressFrom(initial));
  const [errors, setErrors] = useState<ListingFieldErrors>({});
  /**
   * Where the chosen suburb is.
   *
   * Not a pin — a suburb centroid is not the house — but it is where the map
   * should open, so an agent who picked Pakenham is not dropped in Sydney and
   * left to scroll across a state.
   */
  const [suburbCentre, setSuburbCentre] = useState<{ lat: number; lng: number } | null>(null);
  /**
   * The navigation after a successful save is part of the same transition, so
   * the button stays disabled until the next page is actually ready instead of
   * re-enabling for the gap in between and inviting a second submit.
   */
  const [busy, startSaving] = useTransition();
  /**
   * Photos picked on a NEW listing, uploaded once the draft has an id. An edit
   * has its own panel under the form, which talks to the saved listing directly.
   */
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  // ADR 0139: as many place rows as were saved, three at least, twelve at most.
  const [placeRows, setPlaceRows] = useState(() => Math.min(12, Math.max(3, initial?.workspace.nearbyFacilities.length ?? 0)));
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);
  /**
   * Something typed, picked or moved since the form opened (or was last saved). Leaving then asks first: a tab, the
   * sidebar or a reload would otherwise drop it without a word. The workspace remounts the form after a save.
   */
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty && !busy);
  // A rental cannot be sold or under offer, so neither can become one (updateListing refuses it too).
  const rentLocked = editing && (initial.status === 'sold' || initial.status === 'under_offer');

  function invalid(key: string) {
    return errors[key] ? `${styles.input} ${styles.invalid}` : styles.input;
  }

  function Err({ name }: { name: string }) {
    return errors[name] ? (
      <p className={styles.error} role="alert">
        {errors[name]}
      </p>
    ) : null;
  }

  function patchAddress(partial: Partial<AddressState>) {
    setDirty(true);
    setAddress((prev) => ({ ...prev, ...partial }));
  }

  /**
   * A field edited by hand invalidates the pin.
   *
   * Changing the street number after picking a suggestion would otherwise save
   * one address with another address's coordinates, and it would look right on
   * screen while putting the property on the wrong part of the map.
   */
  function editAddressField(partial: Partial<AddressState>) {
    setDirty(true);
    setAddress((prev) => ({
      ...prev,
      ...partial,
      // A pin a person placed survives an address edit. They put it on the
      // property; correcting a misspelled street does not make it wrong, and
      // silently discarding it would undo the one thing they did by hand.
      ...(prev.pinSource === 'manual'
        ? {}
        : { latitude: null, longitude: null, placeId: null, formattedAddress: null }),
    }));
  }

  /**
   * A suburb chosen from the dropdown.
   *
   * Fills suburb, state and postcode together, in the order they are written
   * on an envelope — Pakenham, VIC 3810. Typing them separately is how a
   * listing ends up in "Pakenham NSW 3810", which matches no search anyone
   * will ever run.
   *
   * The street-level pin is dropped: it belonged to a different address, and a
   * suburb centroid is not a substitute for it. The server geocodes the full
   * address on save.
   */
  function applySuburb(place: ResolvedPlace) {
    setDirty(true);
    setSuburbCentre({ lat: place.latitude, lng: place.longitude });
    const isAuState = (AU_STATES as readonly string[]).includes(place.state ?? '');
    setAddress((prev) => ({
      ...prev,
      suburb: place.suburb ?? prev.suburb,
      state: isAuState ? (place.state as string) : prev.state,
      postcode: place.postcode ?? prev.postcode,
      // Suburb and pin are separate things. Choosing a suburb says nothing
      // about where in it the house is, so a pin already placed stays; a
      // suburb centroid would be a worse answer than no pin at all.
      ...(prev.pinSource === 'manual'
        ? {}
        : { latitude: null, longitude: null, placeId: null, formattedAddress: null }),
    }));
    setErrors(({ suburb: _s, postcode: _p, ...rest }) => rest);
  }

  /**
   * A street address chosen from the dropdown.
   *
   * Both halves are kept, because both are searched on: the exact point the
   * provider pinned, and the suburb a buyer types. Neither replaces the other
   * — a pin answers "within 5 km of here" and the suburb answers "Pakenham",
   * and a listing needs to be findable by both.
   *
   * A result carrying no street is a suburb or a region, whatever was typed:
   * Google answers an unrecognised line with the centroid of the state. Taking
   * that as an address would blank the street fields on screen and pin the
   * property hundreds of kilometres away, so it is handled as the suburb it is.
   */
  function applyPlace(place: ResolvedPlace) {
    if (!place.street) {
      applySuburb(place);
      return;
    }
    const isAuState = (AU_STATES as readonly string[]).includes(place.state ?? '');
    setDirty(true);
    setAddress((prev) => ({
      unit: place.unit ?? prev.unit,
      streetNumber: place.streetNumber ?? '',
      street: place.street ?? '',
      suburb: place.suburb ?? prev.suburb,
      state: isAuState ? (place.state as string) : prev.state,
      postcode: place.postcode ?? prev.postcode,
      latitude: place.latitude,
      longitude: place.longitude,
      placeId: place.placeId,
      formattedAddress: place.formatted || null,
      pinSource: 'google',
    }));
    // The picker filled these in, so any complaint about them is stale.
    setErrors(({ suburb: _s, postcode: _p, ...rest }) => rest);
  }

  /**
   * The agent moved the pin.
   *
   * This is a claim by someone who can see the property, so it is recorded as
   * one: the server stops re-geocoding over it, and `geo:backfill` leaves it
   * alone. The place id and the geocoder's line are dropped with it — this is
   * now a point on a map, not one of Google's addresses, and keeping them
   * would say this spot is that address when the agent has just said it is not.
   */
  function movePin(lat: number, lng: number) {
    setDirty(true);
    setAddress((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      placeId: null,
      formattedAddress: null,
      pinSource: 'manual',
    }));
  }

  /** Back to the geocoder's answer. Only offered when there is one to go back to. */
  function resetPin() {
    const p = initial?.property;
    setDirty(true);
    setAddress((prev) => ({
      ...prev,
      latitude: p?.latitude ?? null,
      longitude: p?.longitude ?? null,
      placeId: p?.placeId ?? null,
      formattedAddress: p?.formattedAddress ?? null,
      pinSource: p?.geocodeSource === 'manual' ? 'manual' : p?.latitude != null ? 'google' : null,
    }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (k: string) => String(data.get(k) ?? '');

    const input = {
      property: {
        unit: opt(address.unit),
        streetNumber: opt(address.streetNumber),
        street: opt(address.street),
        suburb: address.suburb,
        state: address.state,
        postcode: address.postcode,
        propertyType: opt(get('propertyType')),
        bedrooms: opt(get('bedrooms')),
        bathrooms: opt(get('bathrooms')),
        carSpaces: opt(get('carSpaces')),
        // A plot may be typed in ha or acres; the column is m². A home's box has no unit picker, so m².
        landAreaSqm: landSqm(get('landAreaSqm'), (get('landUnit') || 'sqm') as LandUnit),
        // Both were missing from the form, so every save wrote them as null over what an import had set.
        buildingAreaSqm: opt(get('buildingAreaSqm')),
        yearBuilt: opt(get('yearBuilt')),
        // Only sent when the picker actually resolved this exact address, so
        // the server geocodes a hand-typed one instead of trusting a stale pin.
        latitude: address.latitude ?? undefined,
        longitude: address.longitude ?? undefined,
        placeId: address.placeId ?? undefined,
        pinSource: address.pinSource ?? undefined,
        formattedAddress: address.formattedAddress ?? undefined,
      },
      listing: {
        channel,
        // A past sale rarely kept its ad copy: a blank headline is the address, as the CSV import does.
        headline: get('headline').trim() || (isSold ? addressHeadline(address) : ''),
        description: opt(get('description')),
        priceDisplay: opt(get('priceDisplay')),
        priceFrom: opt(get('priceFrom')),
        priceTo: opt(get('priceTo')),
        rentPw: opt(get('rentPw')),
        // A rental's move-in day. Missing from the form, so a save cleared the one an import had set.
        availableFrom: opt(get('availableFrom')),
        // ADR 0124: sale only; an empty box (or a rental) clears it.
        auctionEstimate: channel === 'sale' ? (opt(get('auctionEstimate')) ?? null) : null,
        isNewBuild: data.get('isNewBuild') === 'on',
        // ADR 0129: the filled rows only; all three empty clears them.
        highlights: [0, 1, 2]
          .map((i) => ({ title: String(data.get(`highlightTitle${i}`) ?? '').trim(), detail: String(data.get(`highlightDetail${i}`) ?? '').trim() }))
          .filter((h) => h.title || h.detail),
        // ADR 0139: console-only workspace facts. Each is always sent, so an empty box clears it.
        internalDescription: get('internalDescription').trim() || null,
        features: { interior: lines(get('featuresInterior')), exterior: lines(get('featuresExterior')) },
        // A plot has no NatHERS box: not sent, so it is left as it is.
        nathersRating: !data.has('nathersRating') ? undefined : get('nathersRating').trim() === '' ? null : get('nathersRating').trim(),
        nearbyFacilities: Array.from({ length: placeRows }, (_, i) => ({
          label: String(data.get(`placeLabel${i}`) ?? '').trim(),
          detail: String(data.get(`placeDetail${i}`) ?? '').trim(),
        })).filter((x) => x.label || x.detail),
        authority: !data.has('authorityStatus')
          ? undefined
          : get('authorityStatus')
          ? {
              status: get('authorityStatus'),
              signedOn: get('authoritySignedOn') || null,
              expiresOn: get('authorityExpiresOn') || null,
              ref: get('authorityRef').trim() || null,
            }
          : null,
      },
      ...(editing ? {} : { agentUserIds: [] }),
    };

    // Same contract the server enforces, so a bad draft never needs a round
    // trip to come back as an error.
    // A recorded sale keeps its edit without an asking price, as the server does (soldListingDraftSchema).
    const schema = editing
      ? initial.status === 'sold' ? updateSoldListingInputSchema : updateListingInputSchema
      : isSold ? createPastSaleInputSchema : createListingInputSchema;
    const parsed = schema.safeParse(input);
    // The sale's own figures, checked here by the same schema Mark sold and the server use.
    const sale = isSold ? soldDetailsSchema.safeParse({ soldPrice: opt(get('soldPrice')), soldDate: opt(get('soldDate')) }) : null;
    if (!parsed.success || (sale && !sale.success)) {
      const fieldErrors = listingFieldErrors([...(parsed.success ? [] : parsed.error.issues), ...(sale && !sale.success ? sale.error.issues : [])]);
      // Paths arrive as property.suburb / listing.priceTo; the inputs are named
      // by their leaf, so flatten before showing them.
      const flat: ListingFieldErrors = {};
      for (const [key, message] of Object.entries(fieldErrors)) {
        // features.interior.3 → interior; nearbyFacilities.2.label → label.
        flat[key.split('.').filter((part) => !/^\d+$/.test(part)).pop() ?? key] = message;
      }
      setErrors(flat);
      toast({
        variant: 'warning',
        title: 'Check the highlighted fields',
        description: Object.values(flat)[0],
      });
      return;
    }

    setErrors({});

    startSaving(async () => {
      const result = editing
        ? await updateListingAction(initial.id, parsed.data)
        : isSold && sale?.success
          ? await recordPastSaleAction(parsed.data, { soldPrice: sale.data.soldPrice, soldDate: get('soldDate') })
          : await createListingAction(parsed.data);

      if (!result.ok) {
        if ('field' in result && result.field) {
          setErrors({ [result.field.split('.').pop() ?? result.field]: result.error });
        }
        toast({
          variant: 'error',
          title: editing ? 'Changes not saved' : 'Listing not saved',
          description: result.error,
        });
        return;
      }

      // Saved: nothing here is unsaved any more, so the navigation below is not asked about.
      setDirty(false);

      // The listing exists now, so its photos have somewhere to go. One at a
      // time, in the order shown: the first upload becomes the cover.
      if (!editing && 'listingId' in result && pendingPhotos.length > 0) {
        const total = pendingPhotos.length;
        let failure: string | null = null;
        let done = 0;
        setPhotoProgress({ done, total });
        for (const photo of pendingPhotos) {
          const uploaded = await uploadListingPhoto(result.listingId, photo.file);
          if (!uploaded.ok) {
            failure = uploaded.error;
            break;
          }
          done += 1;
          setPhotoProgress({ done, total });
        }

        if (failure) {
          // The draft is saved; only photos are missing. Land on the edit page,
          // where the photo panel shows what made it and can take the rest.
          toast({
            variant: 'warning',
            title: 'Listing saved — some photos did not upload',
            description: `${done} of ${total} uploaded. ${failure} Add the rest from this page.`,
          });
          router.push(`${backHref}/${result.listingId}/edit`);
          router.refresh();
          return;
        }
      }

      // A recorded sale is finished: it opens on its workspace, where the sale is on the address's history.
      if (isSold && 'listingId' in result) {
        toast({ variant: 'success', title: 'Sale recorded', description: 'It is on the address’s sale history now. Nothing else was published.' });
        router.push(`${backHref}/${result.listingId}/edit?tab=overview`);
        router.refresh();
        return;
      }

      // ADR 0124: a new listing goes straight to its Open homes tab, where inspection and auction times are added.
      if (!editing && 'listingId' in result) {
        toast({ variant: 'success', title: 'Listing saved as a draft', description: 'Now add its open homes and auction time. Nothing is public until it is published.' });
        router.push(`${backHref}/${result.listingId}/edit?tab=open_homes`);
        router.refresh();
        return;
      }

      toast({
        variant: 'success',
        title: editing ? 'Listing updated' : 'Listing saved as a draft',
        description: editing
          ? // Deliberately reassuring: the commonest fear when editing a live ad
            // is that saving takes it down. Status is not something this form
            // can change at all.
            'Its status is unchanged — publishing stays a separate step.'
          : 'Nothing is public until it is published.',
      });
      // An edit stays on the listing's workspace, which re-reads it and remounts this form with what was saved.
      // Sending it to the Listings overview made every save a trip out and back in.
      if (editing) router.refresh();
      else {
        router.push(backHref);
        router.refresh();
      }
    });
  }

  // One field, two places: first for Land (its size is the point, in m², ha or acres), last for a home (m²).
  const savedLand = initial?.property.landAreaSqm ?? null;
  const savedInHa = isLand && savedLand !== null && savedLand >= 10_000;
  const landField = (
    <div className={styles.field}>
      <label htmlFor="landAreaSqm">{isLand ? 'Land size' : 'Land (m²)'}</label>
      <div className={styles.inline}>
        <input
          id="landAreaSqm"
          name="landAreaSqm"
          inputMode="decimal"
          className={invalid('landAreaSqm')}
          placeholder={isLand ? '54.23' : '420'}
          defaultValue={savedLand === null ? '' : landInputValue(savedLand, savedInHa ? 'ha' : 'sqm')}
        />
        {/* A plot, or a past sale that may be one: the size can be typed in ha or acres. */}
        {(isLand || isSold) && (
          <select name="landUnit" aria-label="Land size unit" className={styles.select} defaultValue={savedInHa ? 'ha' : 'sqm'}>
            <option value="sqm">m²</option>
            <option value="ha">ha</option>
            <option value="acres">acres</option>
          </select>
        )}
      </div>
      <Err name="landAreaSqm" />
    </div>
  );

  return (
    <form className={styles.form} onSubmit={onSubmit} onChange={() => setDirty(true)}>
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>What are you listing?</h2>
        <p className={styles.sectionHint}>
          This decides which fields and prices apply. Land is shown in the public Build search.
          {editing
            ? ' A listing becomes sold from Mark sold, at the top of this listing or on All Listings.'
            : ' Already sold records a past sale for the address’s history; a live listing is marked sold later, from its status buttons.'}
        </p>
        <div className={styles.channels}>
          {KINDS.filter((k) => !editing || k.id !== 'sold').map((k) => (
            <button
              key={k.id}
              type="button"
              className={kind === k.id ? `${styles.channel} ${styles.channelActive}` : styles.channel}
              aria-pressed={kind === k.id}
              disabled={k.id === 'rent' && rentLocked}
              title={k.id === 'rent' && rentLocked ? (initial?.status === 'sold' ? 'A sold listing stays a sale.' : 'A listing under offer stays a sale.') : undefined}
              onClick={() => {
                if (k.id !== kind) setDirty(true);
                setKind(k.id);
              }}
            >
              <span className={styles.kindLabel}>{k.label}</span>
              <span className={styles.kindHint}>{k.id === 'rent' && rentLocked ? (initial?.status === 'sold' ? 'Not for a sold listing' : 'Not while under offer') : k.hint}</span>
            </button>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>The property</h2>
        <p className={styles.sectionHint}>
          The physical place, kept separate from the ad. If this address already exists it is
          reused, so its history stays in one place.
        </p>

        <div className={styles.wide} style={{ marginBottom: '0.875rem' }}>
          <AddressAutocomplete
            label="Find the address or suburb"
            placeholder="12 Campbell Parade — or just Pakenham"
            // Deliberately unrestricted. Asking Google for street addresses
            // only meant typing "paken" returned nothing at all, which reads as
            // a broken box rather than as "that is not a street". Agents start
            // with whatever they have, and half the time that is the suburb.
            // applyPlace routes a street-less result to the suburb handler, so
            // both answers land in the right fields.
            kinds={undefined}
            // The line the geocoder pinned when there is one, so reopening the
            // form shows what was located rather than what was typed.
            defaultValue={initial?.property.formattedAddress ?? initial?.address ?? ''}
            hint={
              address.latitude !== null
                ? // The pinned line, not just the fact of a pin: an agent who
                  // picked the Manly Vale Campbell Parade instead of the Bondi
                  // one can only see it here.
                  `Pinned: ${address.formattedAddress ?? 'this address'} — it will appear in distance searches.`
                : 'Optional. A full address fills every field and drops the pin; a suburb fills suburb, state and postcode. Type it by hand below if it is not found.'
            }
            onResolved={applyPlace}
          />
        </div>

        <div className={styles.grid}>
          <div className={styles.field}>
            <label htmlFor="unit">Unit</label>
            <input
              id="unit"
              className={invalid('unit')}
              placeholder="3"
              value={address.unit}
              onChange={(e) => editAddressField({ unit: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="streetNumber">Street number</label>
            <input
              id="streetNumber"
              className={invalid('streetNumber')}
              placeholder="12"
              value={address.streetNumber}
              onChange={(e) => editAddressField({ streetNumber: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="street">Street</label>
            <input
              id="street"
              className={invalid('street')}
              placeholder="Campbell Parade"
              value={address.street}
              onChange={(e) => editAddressField({ street: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            {/*
              A picker, not a text box. A mistyped suburb is invisible — the
              listing saves, looks right in the console, and silently matches
              no buyer search. Free text still works for a new estate the
              gazetteer has not caught up with.
            */}
            <AddressAutocomplete
              label="Suburb *"
              placeholder="Pakenham"
              kinds={['locality']}
              value={address.suburb}
              onChange={(v) => editAddressField({ suburb: v })}
              onResolved={applySuburb}
              // Shown back in the order it will be searched and printed, so a
              // wrong state or postcode is visible before the listing is saved
              // rather than after a buyer fails to find it.
              hint={
                address.suburb
                  ? `${address.suburb}, ${address.state}${address.postcode ? ` ${address.postcode}` : ''}`
                  : undefined
              }
            />
            <Err name="suburb" />
          </div>
          <div className={styles.field}>
            <label htmlFor="state">State *</label>
            <select
              id="state"
              className={styles.select}
              value={address.state}
              onChange={(e) => patchAddress({ state: e.target.value })}
            >
              {AU_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="postcode">Postcode *</label>
            {/* Filled by the suburb picker above; editable for the same reason
                the suburb is. */}
            <input
              id="postcode"
              required
              inputMode="numeric"
              className={invalid('postcode')}
              placeholder="2026"
              aria-invalid={Boolean(errors.postcode)}
              value={address.postcode}
              onChange={(e) => editAddressField({ postcode: e.target.value })}
            />
            <Err name="postcode" />
          </div>
          {isLand && landField}
          <div className={styles.field}>
            <label htmlFor="propertyType">Type</label>
            {/*
              A list, not a text box. This was free text, and the public search
              filters on this column and builds its dropdown from the distinct
              values in it — so "sfd" typed once became a property type a buyer
              could filter by forever, and "House" and "house" were two
              different kinds of building. PROPERTY_TYPES is the one list.
            */}
            <select
              // Remounted per kind so Land starts on a land type and Buy on the saved one.
              key={kind}
              id="propertyType"
              name="propertyType"
              className={`${invalid('propertyType')} ${styles.select}`}
              defaultValue={
                isLand
                  ? (LAND_TYPES as readonly string[]).includes(initialType) ? initialType : 'land'
                  : initialType
              }
            >
              {!isLand && <option value="">Not specified</option>}
              {(isLand ? LAND_TYPES : PROPERTY_TYPES).map((t) => (
                <option key={t} value={t}>
                  {propertyTypeLabel(t)}
                </option>
              ))}
            </select>
            <Err name="propertyType" />
          </div>
          {!isLand && (
            <>
          <div className={styles.field}>
            <label htmlFor="bedrooms">Bedrooms</label>
            <input
              id="bedrooms"
              name="bedrooms"
              inputMode="numeric"
              className={invalid('bedrooms')}
              placeholder="3"
              defaultValue={initial?.property.bedrooms ?? ''}
            />
            <Err name="bedrooms" />
          </div>
          <div className={styles.field}>
            <label htmlFor="bathrooms">Bathrooms</label>
            <input
              id="bathrooms"
              name="bathrooms"
              inputMode="decimal"
              className={invalid('bathrooms')}
              placeholder="2"
              defaultValue={initial?.property.bathrooms ?? ''}
            />
            <Err name="bathrooms" />
          </div>
          <div className={styles.field}>
            <label htmlFor="carSpaces">Car spaces</label>
            <input
              id="carSpaces"
              name="carSpaces"
              inputMode="numeric"
              className={invalid('carSpaces')}
              placeholder="1"
              defaultValue={initial?.property.carSpaces ?? ''}
            />
            <Err name="carSpaces" />
          </div>
          {landField}
          <div className={styles.field}>
            <label htmlFor="buildingAreaSqm">Building (m²)</label>
            <input
              id="buildingAreaSqm"
              name="buildingAreaSqm"
              inputMode="decimal"
              className={invalid('buildingAreaSqm')}
              placeholder="215"
              defaultValue={initial?.property.buildingAreaSqm ?? ''}
            />
            <Err name="buildingAreaSqm" />
          </div>
          <div className={styles.field}>
            <label htmlFor="yearBuilt">Year built</label>
            <input
              id="yearBuilt"
              name="yearBuilt"
              inputMode="numeric"
              className={invalid('yearBuilt')}
              placeholder="1998"
              defaultValue={initial?.property.yearBuilt ?? ''}
            />
            <Err name="yearBuilt" />
          </div>
            </>
          )}
          {/* A plot has no building, but a figure already on file is carried through a save, never wiped. */}
          {isLand && (
            <>
              <input type="hidden" name="buildingAreaSqm" value={initial?.property.buildingAreaSqm ?? ''} />
              <input type="hidden" name="yearBuilt" value={initial?.property.yearBuilt ?? ''} />
            </>
          )}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Where it is on the map</h2>
        <p className={styles.sectionHint}>
          Separate from the address above. The address is what buyers read and what a suburb
          search matches; the pin is what a map shows and what a &ldquo;within 5 km&rdquo;
          search measures. They usually agree — when they do not, you are standing in the
          property and the geocoder is not.
        </p>
        <PinField
          pin={{
            latitude: address.latitude,
            longitude: address.longitude,
            source: address.pinSource,
            formattedAddress: address.formattedAddress,
          }}
          onMove={movePin}
          // Typing an address in the map's own box does exactly what typing it
          // at the top of the form does. One behaviour, two ways in.
          onAddressPicked={applyPlace}
          onAdoptAddress={applyPlace}
          fallbackCentre={suburbCentre}
          // Only offered on an edit, and only when the saved row has a pin to
          // go back to. On a new listing there is no earlier answer to restore.
          onReset={initial?.property.latitude != null ? resetPin : undefined}
          label={address.suburb || undefined}
        />
      </section>

      {isSold ? (
        <section className={`${styles.section} ${styles.saleBox}`}>
          <h2 className={styles.sectionTitle}>The sale</h2>
          <p className={styles.sectionHint}>
            What it sold for and when. Recorded as sold straight away and added to the address&apos;s public sale history; it is
            never shown as an ad. The same address and sold date can be recorded once.
          </p>
          <div className={styles.grid}>
            <div className={styles.field}>
              <label htmlFor="soldPrice">Sold price ($) *</label>
              <input id="soldPrice" name="soldPrice" inputMode="decimal" required className={invalid('soldPrice')} placeholder="925000" aria-invalid={Boolean(errors.soldPrice)} />
              <Err name="soldPrice" />
            </div>
            <div className={styles.field}>
              <label htmlFor="soldDate">Sold date *</label>
              <input id="soldDate" name="soldDate" type="date" required max={new Date().toLocaleDateString('en-CA')} className={invalid('soldDate')} aria-invalid={Boolean(errors.soldDate)} />
              <Err name="soldDate" />
            </div>
          </div>
        </section>
      ) : null}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{isSold ? 'The listing (optional)' : 'The advertisement'}</h2>
        <p className={styles.sectionHint}>
          {isSold
            ? 'What the ad said, if you have it. A blank headline is the address. The asking price is optional for a past sale.'
            : 'The price shown to buyers and the numbers used for filtering are stored separately — write the copy you want, and give the range you want it to match on.'}
        </p>
        <div className={styles.grid}>
          <div className={`${styles.field} ${styles.wide}`}>
            <label htmlFor="headline">{isSold ? 'Headline' : 'Headline *'}</label>
            <input
              id="headline"
              name="headline"
              required={!isSold}
              className={invalid('headline')}
              placeholder="Beachfront three bedder with district views"
              aria-invalid={Boolean(errors.headline)}
              defaultValue={initial?.listing.headline ?? ''}
            />
            <Err name="headline" />
          </div>

          {/* ADR 0099: the public site's Build ("New homes") tab searches this. Land is always there (ADR 0127). */}
          {!isLand && (
            <div className={`${styles.field} ${styles.wide}`}>
              <label htmlFor="isNewBuild" className={styles.check}>
                <input
                  id="isNewBuild"
                  name="isNewBuild"
                  type="checkbox"
                  defaultChecked={initial?.listing.isNewBuild ?? false}
                />
                New home, house-and-land or off the plan
              </label>
            </div>
          )}

          {channel === 'rent' ? (
            <div className={styles.field}>
              <label htmlFor="rentPw">Rent per week ($) *</label>
              <input
                id="rentPw"
                name="rentPw"
                inputMode="decimal"
                className={invalid('rentPw')}
                placeholder="1500"
                aria-invalid={Boolean(errors.rentPw)}
                defaultValue={initial?.listing.rentPw ?? ''}
              />
              <Err name="rentPw" />
            </div>
          ) : null}
          {channel === 'rent' ? (
            <div className={styles.field}>
              <label htmlFor="availableFrom">Available from</label>
              <input
                id="availableFrom"
                name="availableFrom"
                type="date"
                className={invalid('availableFrom')}
                defaultValue={initial?.listing.availableFrom ?? ''}
              />
              <Err name="availableFrom" />
            </div>
          ) : (
            <>
              <div className={styles.field}>
                <label htmlFor="priceDisplay">Price text (public)</label>
                <input
                  id="priceDisplay"
                  name="priceDisplay"
                  className={invalid('priceDisplay')}
                  placeholder="Offers over $2.4M"
                  defaultValue={initial?.listing.priceDisplay ?? ''}
                />
                <Err name="priceDisplay" />
              </div>
              <div className={styles.field}>
                <label htmlFor="priceFrom">Search from ($)</label>
                <input
                  id="priceFrom"
                  name="priceFrom"
                  inputMode="decimal"
                  className={invalid('priceFrom')}
                  placeholder="2400000"
                  defaultValue={initial?.listing.priceFrom ?? ''}
                />
                <Err name="priceFrom" />
              </div>
              <div className={styles.field}>
                <label htmlFor="priceTo">Search to ($)</label>
                <input
                  id="priceTo"
                  name="priceTo"
                  inputMode="decimal"
                  className={invalid('priceTo')}
                  placeholder="2600000"
                  aria-invalid={Boolean(errors.priceTo)}
                  defaultValue={initial?.listing.priceTo ?? ''}
                />
                <Err name="priceTo" />
              </div>
              {isSold ? null : (
              <div className={styles.field}>
                <label htmlFor="auctionEstimate">Reserve price ($)</label>
                <input
                  id="auctionEstimate"
                  name="auctionEstimate"
                  inputMode="decimal"
                  className={invalid('auctionEstimate')}
                  placeholder="715000"
                  aria-invalid={Boolean(errors.auctionEstimate)}
                  aria-describedby="auctionEstimateHint"
                  defaultValue={initial?.listing.auctionEstimate ?? ''}
                />
                <Err name="auctionEstimate" />
              </div>
              )}
              {isSold ? null : (
                <p id="auctionEstimateHint" className={`${styles.sectionHint} ${styles.wide}`} style={{ margin: 0 }}>
                  Reserve price: going to auction? The minimum price the seller will accept, shown to buyers beside the auction time. The price text is separate: write it however you like. Set the time on the Inspections &amp; auction tab.
                </p>
              )}
            </>
          )}

          <div className={`${styles.field} ${styles.wide}`}>
            <label htmlFor="description">Description</label>
            <textarea
              id="description"
              name="description"
              className={styles.textarea}
              placeholder="What a buyer should know about this home."
              defaultValue={initial?.listing.description ?? ''}
            />
          </div>

          {/* ADR 0129: written by a person; shown on the public page as "Property highlights". */}
          <fieldset className={`${styles.field} ${styles.wide}`} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>Property highlights</legend>
            <p className={styles.sectionHint}>Up to three, shown on the public listing. A short title and one line each.</p>
            {[0, 1, 2].map((i) => (
              <div key={i} className={styles.highlight}>
                <input
                  name={`highlightTitle${i}`}
                  aria-label={`Highlight ${i + 1} title`}
                  className={styles.input}
                  maxLength={60}
                  placeholder={['Terrace with bay views', 'Private apartment layout', 'Close to transport'][i]}
                  defaultValue={initial?.listing.highlights[i]?.title ?? ''}
                />
                <input
                  name={`highlightDetail${i}`}
                  aria-label={`Highlight ${i + 1} line`}
                  className={styles.input}
                  maxLength={140}
                  placeholder={['Large sunny terrace for alfresco dining', 'No apartments above or on either side', 'Trams 100 m away, train station a 10-minute walk'][i]}
                  defaultValue={initial?.listing.highlights[i]?.detail ?? ''}
                />
              </div>
            ))}
            <Err name="title" />
            <Err name="detail" />
            <Err name="highlights" />
          </fieldset>
        </div>
      </section>

      {/* ADR 0139: the workspace's own facts — Property Details and Listing & Agency read them. Never on the public site. */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Workspace details (console only)</h2>
        <p className={styles.sectionHint}>
          Kept in the console for your agency — none of this is shown on the public listing. All optional.
        </p>
        <div className={styles.grid}>
          <div className={`${styles.field} ${styles.wide}`}>
            <label htmlFor="internalDescription">Internal agent description</label>
            <textarea
              id="internalDescription"
              name="internalDescription"
              className={`${styles.textarea} ${errors.internalDescription ? styles.invalid : ''}`}
              style={{ minHeight: 88 }}
              maxLength={5000}
              placeholder="Vendor motivations, access notes, what to tell buyers on the phone."
              defaultValue={initial?.workspace.internalDescription ?? ''}
            />
            <Err name="internalDescription" />
          </div>
          <div className={styles.field}>
            <label htmlFor="featuresInterior">Interior features</label>
            <textarea
              id="featuresInterior"
              name="featuresInterior"
              className={`${styles.textarea} ${errors.interior ? styles.invalid : ''}`}
              style={{ minHeight: 96 }}
              placeholder={'One per line\nHydronic heating\nTasmanian oak floors'}
              defaultValue={initial?.workspace.features.interior.join('\n') ?? ''}
            />
            <Err name="interior" />
          </div>
          <div className={styles.field}>
            <label htmlFor="featuresExterior">Exterior &amp; additional features</label>
            <textarea
              id="featuresExterior"
              name="featuresExterior"
              className={`${styles.textarea} ${errors.exterior ? styles.invalid : ''}`}
              style={{ minHeight: 96 }}
              placeholder={'One per line\nNorth-facing deck\nPlunge pool'}
              defaultValue={initial?.workspace.features.exterior.join('\n') ?? ''}
            />
            <Err name="exterior" />
          </div>
          {isLand ? null : (
            <div className={styles.field}>
              <label htmlFor="nathersRating">NatHERS rating (stars)</label>
              <input
                id="nathersRating"
                name="nathersRating"
                inputMode="decimal"
                className={invalid('nathersRating')}
                placeholder="6.5"
                defaultValue={initial?.workspace.nathersRating ?? ''}
              />
              <Err name="nathersRating" />
            </div>
          )}
          <fieldset className={`${styles.field} ${styles.wide}`} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>Location &amp; nearby facilities</legend>
            <p className={styles.sectionHint}>As you would tell a buyer: a place and how far, e.g. “Richmond Station” · “450 m”. Up to 12.</p>
            {Array.from({ length: placeRows }, (_, i) => (
              <div key={i} className={styles.highlight}>
                <input
                  name={`placeLabel${i}`}
                  aria-label={`Nearby place ${i + 1}`}
                  className={styles.input}
                  maxLength={60}
                  placeholder={['Richmond Station', 'Richmond Primary School', 'Swan St dining'][i] ?? 'Place'}
                  defaultValue={initial?.workspace.nearbyFacilities[i]?.label ?? ''}
                />
                <input
                  name={`placeDetail${i}`}
                  aria-label={`Nearby place ${i + 1} distance or note`}
                  className={styles.input}
                  maxLength={60}
                  placeholder={['450 m', '600 m', '220 m'][i] ?? 'Distance or note'}
                  defaultValue={initial?.workspace.nearbyFacilities[i]?.detail ?? ''}
                />
              </div>
            ))}
            {placeRows < 12 ? (
              <button type="button" className={styles.ghost} style={{ justifySelf: 'start' }} onClick={() => setPlaceRows((n) => Math.min(12, n + 1))}>
                Add a place
              </button>
            ) : null}
            <Err name="label" />
            <Err name="nearbyFacilities" />
          </fieldset>
          {isSold && !editing ? null : (
            <fieldset className={`${styles.field} ${styles.wide}`} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend>Selling authority</legend>
              <p className={styles.sectionHint}>The agency agreement. A signed one needs both dates — the Listings overview counts the ones expiring in 14 days.</p>
              <div className={styles.grid}>
                <div className={styles.field}>
                  <label htmlFor="authorityStatus">Status</label>
                  <select id="authorityStatus" name="authorityStatus" className={styles.select} defaultValue={initial?.workspace.authority?.status ?? ''}>
                    <option value="">Not recorded</option>
                    <option value="pending">Pending signature</option>
                    <option value="signed">Signed</option>
                    <option value="ended">Ended</option>
                  </select>
                </div>
                <div className={styles.field}>
                  <label htmlFor="authoritySignedOn">Signed on</label>
                  <input id="authoritySignedOn" name="authoritySignedOn" type="date" className={invalid('signedOn')} defaultValue={initial?.workspace.authority?.signedOn ?? ''} />
                  <Err name="signedOn" />
                </div>
                <div className={styles.field}>
                  <label htmlFor="authorityExpiresOn">Expires on</label>
                  <input id="authorityExpiresOn" name="authorityExpiresOn" type="date" className={invalid('expiresOn')} defaultValue={initial?.workspace.authority?.expiresOn ?? ''} />
                  <Err name="expiresOn" />
                </div>
                <div className={styles.field}>
                  <label htmlFor="authorityRef">Agreement ref</label>
                  <input id="authorityRef" name="authorityRef" className={invalid('ref')} maxLength={64} placeholder="ESA-2026-884" defaultValue={initial?.workspace.authority?.ref ?? ''} />
                  <Err name="ref" />
                </div>
              </div>
            </fieldset>
          )}
        </div>
      </section>

      {editing ? null : (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Photos</h2>
          <p className={styles.sectionHint}>
            Optional. Pick them now and they upload with the draft, or add them later from Edit.
          </p>
          <PendingListingPhotos photos={pendingPhotos} onChange={setPendingPhotos} disabled={busy} />
        </section>
      )}

      <div className={styles.footer}>
        <button type="submit" className={styles.submit} disabled={busy}>
          <span className={styles.glyph} aria-hidden>
            save
          </span>
          {busy
            ? photoProgress
              ? `Uploading photos ${Math.min(photoProgress.done + 1, photoProgress.total)} of ${photoProgress.total}…`
              : 'Saving…'
            : editing
              ? 'Save changes'
              : isSold
                ? 'Record the sale'
                : 'Save as draft'}
        </button>
        <button
          type="button"
          className={styles.ghost}
          disabled={busy}
          onClick={() => {
            if (!dirty || window.confirm(UNSAVED_MESSAGE)) router.push(backHref);
          }}
        >
          Cancel
        </button>
        <p className={styles.note}>
          {editing
            ? 'Editing never changes whether a listing is public. Publish, withdraw and Mark sold are the status buttons at the top of this listing.'
            : isSold
              ? 'A recorded sale is never an ad: it goes straight to the address’s sale history.'
              : 'Saved listings start as drafts. Nothing reaches the public site until it is published.'}
        </p>
      </div>
    </form>
  );
}
