# Listing import template (ADR 0029)

`listings-template.csv` is the file format for the bulk listing import. The client asked us to
define it to match how a listing is created in the console today. Every column, whether it is
required, and where it goes are in **ADR 0029 → Decided → "The CSV template"**.

The three example rows (all fictional — `example.com` addresses):

1. **`AG-1001`** — a house **for sale, live**, with a display price AND a searchable range
   (both are stored, non-negotiable #6), an auction time, two agents (first is lead) and three
   photo links in display order.
2. **`AG-1002`** — a **unit for rent, live** (`2/6E Main Street`): weekly rent, available-from
   date, no sale price, two agents `;`-separated.
3. **`AG-0874`** — **sold history**: status `sold` with `sold_price` and `sold_date` (both
   required for a sale), no photos. One address may have several sold rows (one per sale); the same address and
   sold date twice is a duplicate. `agent_name` (ADR 0138) names who sold it when they have no account here: kept
   on an owner's or admin's import, with no agent attached, so no one present is credited and an offer goes to
   the agency's admins. An agent email that matches a member wins over the name.

`past-sales-template.csv` is the short form for an agency's sold history (1,000s of rows): `street_number`,
`street`, `suburb`, `state`, `postcode`, `sold_price`, `sold_date`, and any of the other columns. A row with a sold
price or date and no status is a sale; no channel means sale; no headline means the street address. On an owner's
or admin's import the sold price is the price (no asking price needed); an agent's import goes to approval as an
ad, so it still needs one.

What each row needs (2026-12-27): the file must map `suburb`, `state` and `postcode`. A live, under-offer,
withdrawn or draft row also needs a `channel` and a price (`price_display` / `price_from` / `price_to` for a sale,
`rent_pw` for a rental). A blank `status` is `draft` (nothing goes public by accident) unless the row carries a
sale. A blank `headline` becomes the street address, or "House in Pakenham" without one. Words agencies' exports
use are read: channel `For Sale`, `Buy`, `Lease`, `Rental`…; status `Active`, `Current`, `Under Contract`,
`Off market`, `Settled`…. A finished lease cannot be imported yet. `land_area_sqm` takes `450`, `450 m²`,
`2.5 ha` or `3 acres` (stored in m²).

Rules a file must follow: UTF-8, comma-separated, a header row, dates `DD/MM/YYYY` or `YYYY-MM-DD` (never
month-first; auction a date and a 24-hour time, e.g. `14/11/2026 11:00`; open homes `YYYY-MM-DD HH:mm-HH:mm`
separated by `;`, both in the property's time zone), money in whole dollars (`$` and commas are fine; `850k` and
`$1.2m` are refused, never guessed), text with commas in double quotes, photos separated by `|`. A bad open-home time is a warning and the listing still imports; importing adds times and
never deletes them (ADR 0081).
Column order does not matter (the mapping screen matches by header); extra columns are ignored.
