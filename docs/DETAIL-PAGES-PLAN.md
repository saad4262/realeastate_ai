# Detail pages, Build = land, agent and agency pages, reviews: the plan (2026-12-19)

From the user's 10 Stitch screens and their answers on 2026-12-19. Each step is built, checked and shown before the next.
Exact layouts come from Stitch (MCP) once it is connected; until then the screenshots.

## What the user decided
- **Build** shows empty land (plots: type Land or Acreage, for sale) **and** house-and-land / off the plan (the existing "New home" tick).
  When listing, the agent first picks **Buy / Rent / Land**. Sold is not picked here: a listing becomes sold later, from the listing.
- **Search sidebar:** no ads. Only "Suburbs near X" plus two new suggestion panels, "Popular in X" and "Cheapest in X".
  "About X" and "Agents listing in X" leave the sidebar (Suburb AI stays reachable from the suburb link on every listing).
- **Reviews:** people review an agent or an agency (stars + comment). A review of an agent also counts for that agent's agency, and the agency
  is told about it.
- **No invented figures:** every number on these pages comes from SQL (non-negotiable #4). The design's "2025 Top Agent" badges, agent video
  and awards are left out until there is data for them.
- **Auction:** the design's "Reserve $640,000" becomes **"Estimated auction price"** (ADR 0124: the reserve is the seller's private number).

## Step 1. Listing form: Buy / Rent / Land, and Build searches land (ADR 0127)
- Form opens with three cards: **Buy** (for sale), **Rent**, **Land** (for sale, type Land; Acreage selectable). Land hides beds, baths and cars and
  asks for land size first. No new column: Land = `channel 'sale'` + `property_type 'land' | 'acreage'`.
- Build tab query: `is_new_build OR property_type in ('land','acreage')`, sale only. Unit test on the filter, e2e: a land listing shows in Build.

## Step 2. Property detail page, one page in four looks (screens 3, 4, 5, 6)
Same address `/listing/[id]`. Layout from the design:
- **Top:** agency colour bar with logo; left card (address, beds/baths/cars/type, price, inspection and auction lines, Share / Save); photo grid
  right (big photo, floorplan, +N).
- **Below:** map with "Explore nearby" | right column: agency card with its agents (photo, phone shown on click), **Get in touch**, **Save property**.
- **Sections in order:** Property highlights, description with Read more, Property features, Inspections (Add to plan, "None of these times suit?
  Request an inspection", See my inspection plan), Attend the auction (Add auction to plan), Floorplans and tours.
- **By kind:**
  - **Buy (3):** price guide; for an auction, "Auction <date>" and the **Estimated auction price**.
  - **Rent (4):** "$650 per week", available from, inspections, no auction block.
  - **Build / Land (5):** land size leads; no beds/baths for land; Land & zoning section shown high.
  - **Sold (6):** "$840,000 · Sold on 15 December 2025", no inspections or auction, "Get in touch" becomes "Ask about a similar home",
    similar homes for sale.
- **What the page already has stays, moved below the design's sections:** price history, costs to buy, Explain this home, similar homes,
  before you buy, due diligence. The "What this page cannot show yet" card goes.
- **Property highlights:** the design says "AI-generated from property description". That is a model call per listing, cached on the listing,
  labelled, no numbers (#4, #7). Built last in this step, behind its own switch; until then the section is not drawn.

## Step 3. Address search: the right look for what the address is (the 7th point)
An address search opens the pin-pointed property page in the look of its current listing (for sale, rent, land or sold), and the plain
property page when nothing is listed. No new data.

## Step 4. Search sidebar (screens 1, 2)
- Keep "Suburbs near X".
- **Popular in X:** the most saved listings in the last 14 days, from `shortlist`, ties by newest.
- **Cheapest in X:** the lowest `price_from` (sale) or `rent_pw` (rent) live listings. Listings without a price are left out, never guessed.
- Remove "About X" and "Agents listing in X" from the sidebar. Each panel is one SQL statement (`query-count.test`).

## Step 5. Find agents cards (screens 7, 8), user side
Restyle the existing Agent and Agency cards (ADR 0123) to the design: agency colour bar, photo, name, title, agency, stars and review count
(from step 7), figures for the searched suburb and all suburbs, recently sold thumbnails, Enquire and **Request a free appraisal**
(both become real: an `enquiry` / `appraisal` lead to the agent or agency). Sale and rent performance on the agency card.

## Step 6. Agency page and agent page (screens 9, 10), new
- **Addresses:** `/agency/<slug>` and `/agent/<slug>` (both slugs exist).
- **Agency page (9):**
  - Header with colour bar and logo, name, office address, stars, the agency's people.
  - Tabs: Overview, Properties, Performance, About, Reviews, Contact.
  - Market performance snapshot: median sold price, median days advertised, sold, for sale; the same for rent.
  - Property spotlight: its listings with an open home soon.
  - Our properties: map with Sold | For sale | Leased | For rent, plus 12 months.
  - Right card: Request a free appraisal, Enquire, Call agency.
- **Agent page (10):**
  - Header with photo, title at agency, years of experience, stars.
  - Performance snapshot.
  - The agent's properties: a map and a list (Sold / For sale).
  - Performance by property type (apartments, houses, townhouses: sold count, median price, days).
  - About: bio and specialties from `agent_profile`.
  - Right card: appraisal, enquire, call.
- **Rules:**
  - Every figure is SQL over 12 months.
  - A page is public only for an active agency and an agent with a live or sold listing.
  - Cards and names link here.

## Step 7. Reviews (ADR 0128, migration)
- **Table `review`:** author, agency (always set), agent (set when it is about an agent), stars 1 to 5, comment (up to 1,000 characters),
  created, hidden (by whom, why).
  - The agency on an agent's review is the agent's agency **at the time of writing**, so it stays with that agency if the agent moves.
- **Who can review:**
  - A signed-in person with a verified email.
  - One review per person per agent, and one per agency; they can edit or delete it.
  - Nobody can review their own agency or its agents.
- **Rating:**
  - The agent's stars are the average of the reviews about them.
  - The agency's stars are the average of all reviews with its id: the direct ones and its agents' ones. Both are computed in SQL.
- **Told:** the agent and the agency owner get a notification (and an email if they have email on) for each new review.
  - In the console they get a Reviews page: read and reply.
  - The reply is shown under the review.
- **Safety (Australian Consumer Law, fake or suppressed reviews):**
  - An agency cannot hide or delete a review.
  - Only the platform admin can hide one (with a reason, logged).
  - Anyone can report one.
- **Permissions:**
  - `can(actor, 'review:create' | 'review:reply' | 'review:hide', …)`, each with a permission test.
- **Not in this step:** the design's tags ("Great communicator (199)") and AI "Review highlights" summary. They can come after real reviews exist.

## Order and checks
1 → 2 → 3 → 4 → 5 → 7 → 6 (reviews before the pages that show them). Each step:
- **Tests:** unit tests and the query count, plus a smoke check for each new rule.
- **Browser:** an e2e test for the main path, and both `next build`s.
- **Shown to the user before the next step.**
- **Database changes:** only step 7 changes the database. It goes to production with the user's go and a backup first.

## Not planned
Ads, paid "top agent" ranking, bidding on auctions, agent video and awards, the AI review summary.
