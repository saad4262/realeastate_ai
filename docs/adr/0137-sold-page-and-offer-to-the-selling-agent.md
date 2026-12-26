# 0137: A sold home's page is the listing's Sold look, and its offer reaches the agent who sold it

**Status:** accepted 2026-12-26 (the user: "agent ko bhi lead aur email jaye ... last agency or agent jisne sold ki").

- **Page.** `/property/<id>` for an address with a sale redirects to that sale's `/listing/<id>` (the buy/rent layout's Sold
  look), through `addressDestination`, so it never bounces back. The old page stays only as the fallback when no sale can be
  shown there (a suspended agency's). The Sold look shows "Last sold on", the Watch button, every sale at the address with its
  lead agent and agency, and, on the latest sale only, "Make an offer" with the private offer form (ADR 0012).
- **Offer routing.** Still one statement to the agency of the latest sale. Now it is also `assigned_to` that sale's lead agent
  (`leadAgentIdSql`, as an enquiry is), and the offer email goes to the owners and admins plus that agent if still active.
- **Permission.** Amends ADR 0012 / `lead:read_offer`: owners and admins read every offer; any other member reads an offer
  only while it is assigned to them (`ownerId`). The inbox-level answer for them stays "no", so the Offers tab and folder and
  the offer counts badge stay admin-only. Leads and mail lists show an agent offers assigned to them and no others.
- **Amended the same day (the user: "contacts mein bhi dikhao aur reassign bhi allow karo").** An offer makes its contact
  visible to the member it is assigned to (contacts/visibility.ts, both the SQL and can()'s facts), and an admin may assign or
  reassign an offer to any active member (`maySeeKind` and the picker ask as if it were theirs). Reassigning takes it away from
  the previous agent. The assistant's lead tools still never return an offer.
