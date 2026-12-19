# 0128: Reviews of agents and agencies on this site

**Status:** accepted 2026-12-19 (the user, docs/DETAIL-PAGES-PLAN.md step 7). Amends ADR 0049 (admin read-only) for one action.

- **`review`** (migration 0124): author, agency (always), agent (when it is about an agent), stars 1-5, comment up to 1,000 characters,
  the agency's one reply, and hidden (when, by whom, why). On an agent's review the agency is the agent's agency **when written**, so it
  stays with that agency if the agent moves. CHECKs hold the ranges; one review per person per agent and per agency (partial unique indexes);
  the author may edit or delete theirs. **`review_report`**: anyone signed in may report a review once, with a reason.
- **Who may review** (`can(actor, 'review:create')`): signed in, email verified, not a member of that agency (so never its agents either),
  and only an agent or agency the public can see (the Find agents rule: a public listing or a sale in 12 months).
- **Ratings are SQL**: an agent's stars average the visible reviews about them; an agency's average every visible review with its id,
  direct and its agents'. Never a model, never stored.
- **Told**: each new review rings the bell of the agent and the agency's owners, and emails them when mail is configured. The console has
  a Reviews page (agency: all; agent: theirs) to read and reply (`review:reply`: the reviewed agent, or an owner/admin). The reply shows
  under the review.
- **Australian Consumer Law**: the agency cannot hide, edit or delete a review. Only a platform admin can hide one (`review:hide`), with a
  reason, written to the audit log. This is the one write a platform admin has (ADR 0049); it is not open to a `platform` view actor.
- Not here: review tags and an AI review summary (DETAIL-PAGES-PLAN "Not planned").
- Numbered 0126 while it was being built; renumbered because `main` took 0125 and 0126 first. Migration 0124's own comment still says
  ADR 0126: production's ledger holds that file's sha256, so the file is not edited.
