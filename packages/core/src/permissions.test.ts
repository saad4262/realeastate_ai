import { describe, expect, it } from 'vitest';
import { can, type Actor } from './permissions';

const agencyA = '11111111-1111-1111-1111-111111111111';
const agencyB = '22222222-2222-2222-2222-222222222222';
const listingA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const listingB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

describe('can()', () => {
  it('denies Agency A agent editing Agency B listing', () => {
    const actor: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
      listingAgentOf: [listingA],
    };
    expect(
      can(actor, 'listing:edit', {
        type: 'listing',
        id: listingB,
        agencyId: agencyB,
      }),
    ).toBe(false);
  });

  it('allows listing agent to edit own agency listing', () => {
    const actor: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
      listingAgentOf: [listingA],
    };
    expect(
      can(actor, 'listing:edit', {
        type: 'listing',
        id: listingA,
        agencyId: agencyA,
      }),
    ).toBe(true);
  });

  it('allows owner to edit any listing in agency without being listing_agent', () => {
    const actor: Actor = {
      userId: 'owner-a',
      agencyId: agencyA,
      membershipRole: 'owner',
    };
    expect(
      can(actor, 'listing:edit', {
        type: 'listing',
        id: listingA,
        agencyId: agencyA,
      }),
    ).toBe(true);
  });

  it('denies agent team:manage', () => {
    const actor: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
    };
    expect(can(actor, 'team:manage', { type: 'team', agencyId: agencyA })).toBe(false);
  });

  it('allows admin agency:billing', () => {
    const actor: Actor = {
      userId: 'admin-a',
      agencyId: agencyA,
      membershipRole: 'admin',
    };
    expect(can(actor, 'agency:billing', { type: 'agency', agencyId: agencyA })).toBe(true);
  });

  it('allows owner console:agency and denies agent', () => {
    const owner: Actor = {
      userId: 'owner-a',
      agencyId: agencyA,
      membershipRole: 'owner',
    };
    const agent: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
    };
    expect(can(owner, 'console:agency', { type: 'console' })).toBe(true);
    expect(can(agent, 'console:agency', { type: 'console' })).toBe(false);
  });

  it('allows agent console:agent and denies user without membership', () => {
    const agent: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
    };
    const orphan: Actor = { userId: 'orphan' };
    expect(can(agent, 'console:agent', { type: 'console' })).toBe(true);
    expect(can(orphan, 'console:agent', { type: 'console' })).toBe(false);
  });

  it('one email, one role (ADR 0150): owner and admin are refused the agent desk, every other role gets it', () => {
    for (const role of ['owner', 'admin'] as const) {
      expect(can({ userId: 'u', agencyId: agencyA, membershipRole: role }, 'console:agent', { type: 'console' })).toBe(false);
    }
    for (const role of ['agent', 'assistant', 'read_only', 'property_manager'] as const) {
      expect(can({ userId: 'u', agencyId: agencyA, membershipRole: role }, 'console:agent', { type: 'console' })).toBe(true);
    }
  });

  it('denies Agency B admin from console:agency when acting without own membership context', () => {
    // console:agency is identity+membership based (not cross-resource); orphan still denied
    const noAgency: Actor = {
      userId: 'admin-b',
      membershipRole: 'admin',
    };
    expect(can(noAgency, 'console:agency', { type: 'console' })).toBe(false);
  });

  /**
   * The lead inbox, and the one row in it that is not ordinary business.
   *
   * Two actions rather than one, because the answer differs by WHAT is being
   * read and `can()` cannot see a row's kind. Splitting it is what keeps the
   * decision in this file instead of becoming a role check inside a query,
   * which non-negotiable #2 forbids.
   */
  describe('the lead inbox', () => {
    const inbox = { type: 'lead', agencyId: agencyA };
    const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };
    const admin: Actor = { userId: 'admin-a', agencyId: agencyA, membershipRole: 'admin' };
    const agent: Actor = { userId: 'agent-a', agencyId: agencyA, membershipRole: 'agent' };
    const assistant: Actor = { userId: 'asst-a', agencyId: agencyA, membershipRole: 'assistant' };

    it("denies another agency's owner the whole inbox", () => {
      const outsider: Actor = { userId: 'owner-b', agencyId: agencyB, membershipRole: 'owner' };
      expect(can(outsider, 'lead:read', inbox)).toBe(false);
      expect(can(outsider, 'lead:read_offer', inbox)).toBe(false);
    });

    it('lets any active member open the inbox', () => {
      // An enquiry is ordinary business and the agent working that campaign is
      // the one who has to answer it. Admin-only here would leave the agent
      // desk with an inbox it cannot open.
      for (const actor of [owner, admin, agent, assistant]) {
        expect(can(actor, 'lead:read', inbox)).toBe(true);
      }
    });

    it('lets only the people who run the agency read a private offer', () => {
      /**
       * The one that matters. An offer is a named person's financial intent
       * about somebody's home, with contact details attached. This has to agree
       * with `agencyNotificationRecipients`, which mails owners and admins only
       * — if the two ever disagree, somebody is either emailed something they
       * cannot open or can open something they were never told about.
       */
      expect(can(owner, 'lead:read_offer', inbox)).toBe(true);
      expect(can(admin, 'lead:read_offer', inbox)).toBe(true);
      expect(can(agent, 'lead:read_offer', inbox)).toBe(false);
      expect(can(assistant, 'lead:read_offer', inbox)).toBe(false);
    });

    it('lets an agent read an offer assigned to them, and no other (ADR 0137)', () => {
      const mine = { ...inbox, id: 'offer-1', ownerId: agent.userId };
      const theirs = { ...inbox, id: 'offer-2', ownerId: 'someone-else' };
      expect(can(agent, 'lead:read_offer', mine)).toBe(true);
      expect(can(agent, 'lead:read_offer', theirs)).toBe(false);
      expect(can(assistant, 'lead:read_offer', mine)).toBe(false);
      expect(can(agent, 'lead:read_offer', { ...mine, agencyId: 'other-agency' })).toBe(false);
      // No membership: a matching id alone is not enough.
      expect(can({ userId: agent.userId, agencyId: inbox.agencyId }, 'lead:read_offer', mine)).toBe(false);
    });

    it('refuses an actor with no membership at all', () => {
      const orphan: Actor = { userId: 'orphan' };
      expect(can(orphan, 'lead:read', inbox)).toBe(false);
      expect(can(orphan, 'lead:read_offer', inbox)).toBe(false);
    });

    it('is strictly narrower for offers than for the inbox', () => {
      // Whoever may read an offer may always open the inbox. The reverse is the
      // whole point and must not quietly become true.
      for (const actor of [owner, admin, agent, assistant]) {
        if (can(actor, 'lead:read_offer', inbox)) {
          expect(can(actor, 'lead:read', inbox)).toBe(true);
        }
      }
      expect(can(agent, 'lead:read', inbox)).toBe(true);
      expect(can(agent, 'lead:read_offer', inbox)).toBe(false);
    });

    describe('triage', () => {
      const lead = (assignedTo?: string) => ({
        type: 'lead',
        id: 'lead-1',
        agencyId: agencyA,
        ...(assignedTo ? { ownerId: assignedTo } : {}),
      });

      it('lets an admin move any lead, assigned or not', () => {
        for (const actor of [owner, admin]) {
          expect(can(actor, 'lead:update', lead())).toBe(true);
          expect(can(actor, 'lead:update', lead('agent-a'))).toBe(true);
        }
      });

      it('lets a member move only the lead assigned to them', () => {
        expect(can(agent, 'lead:update', lead('agent-a'))).toBe(true);
        expect(can(agent, 'lead:update', lead('asst-a'))).toBe(false);
        // Unassigned is nobody's job yet, so not this agent's to close.
        expect(can(agent, 'lead:update', lead())).toBe(false);
        expect(can(assistant, 'lead:update', lead('agent-a'))).toBe(false);
      });

      it("refuses another agency, even an owner, even one 'assigned' by id", () => {
        const outsider: Actor = { userId: 'agent-a', agencyId: agencyB, membershipRole: 'owner' };
        // Same user id as the assignee: tenancy is checked before ownership.
        expect(can(outsider, 'lead:update', lead('agent-a'))).toBe(false);
        expect(can(outsider, 'lead:assign', lead())).toBe(false);
      });

      it('refuses a former member whose membership is gone', () => {
        const left: Actor = { userId: 'agent-a', agencyId: agencyA };
        expect(can(left, 'lead:update', lead('agent-a'))).toBe(false);
      });

      it('lets only admins assign', () => {
        expect(can(owner, 'lead:assign', lead())).toBe(true);
        expect(can(admin, 'lead:assign', lead())).toBe(true);
        expect(can(agent, 'lead:assign', lead('agent-a'))).toBe(false);
        expect(can(assistant, 'lead:assign', lead())).toBe(false);
      });
    });
  });

  /**
   * The approval step (ADR 0014): agents submit, owners and admins publish.
   */
  describe('submitting and publishing a listing', () => {
    const resource = { type: 'listing', id: listingA, agencyId: agencyA };
    const named: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
      listingAgentOf: [listingA],
    };
    const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };
    const admin: Actor = { userId: 'admin-a', agencyId: agencyA, membershipRole: 'admin' };

    it('lets the named agent submit but never publish', () => {
      expect(can(named, 'listing:submit', resource)).toBe(true);
      expect(can(named, 'listing:publish', resource)).toBe(false);
    });

    it('lets owners and admins publish', () => {
      expect(can(owner, 'listing:publish', resource)).toBe(true);
      expect(can(admin, 'listing:publish', resource)).toBe(true);
    });

    it('refuses submit to an agent not named on the listing, and publish across agencies', () => {
      const other: Actor = { userId: 'agent-x', agencyId: agencyA, membershipRole: 'agent' };
      expect(can(other, 'listing:submit', resource)).toBe(false);
      const outsider: Actor = { userId: 'owner-b', agencyId: agencyB, membershipRole: 'owner' };
      expect(can(outsider, 'listing:publish', resource)).toBe(false);
      expect(can(outsider, 'listing:submit', resource)).toBe(false);
    });
  });

  /**
   * An agent's leads (ADR 0014): theirs, or their listing's.
   */
  describe("an agent's view of one lead", () => {
    const named: Actor = {
      userId: 'agent-a',
      agencyId: agencyA,
      membershipRole: 'agent',
      listingAgentOf: [listingA],
    };
    const lead = (over: { ownerId?: string; listingId?: string | null } = {}) => ({
      type: 'lead',
      id: 'lead-1',
      agencyId: agencyA,
      ...over,
    });

    it('reads a lead assigned to them, from any listing', () => {
      expect(can(named, 'lead:read', lead({ ownerId: 'agent-a', listingId: listingB }))).toBe(true);
    });

    it("reads their own listing's lead, assigned to anyone or no one", () => {
      expect(can(named, 'lead:read', lead({ listingId: listingA }))).toBe(true);
      expect(can(named, 'lead:read', lead({ listingId: listingA, ownerId: 'agent-x' }))).toBe(true);
    });

    it("does not read another agent's lead, or one with no listing", () => {
      expect(can(named, 'lead:read', lead({ listingId: listingB }))).toBe(false);
      expect(can(named, 'lead:read', lead({ listingId: listingB, ownerId: 'agent-x' }))).toBe(false);
      expect(can(named, 'lead:read', lead({ listingId: null }))).toBe(false);
    });

    it('works an unassigned lead from their listing, but not one assigned to someone else', () => {
      expect(can(named, 'lead:update', lead({ listingId: listingA }))).toBe(true);
      expect(can(named, 'lead:update', lead({ listingId: listingA, ownerId: 'agent-x' }))).toBe(false);
    });

    it('never reads the whole agency, which admins do', () => {
      expect(can(named, 'lead:read_all', { type: 'lead', agencyId: agencyA })).toBe(false);
      const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };
      expect(can(owner, 'lead:read_all', { type: 'lead', agencyId: agencyA })).toBe(true);
      expect(can(owner, 'lead:read', lead({ listingId: listingB, ownerId: 'agent-x' }))).toBe(true);
    });
  });

  /**
   * Recording a sale.
   *
   * `listing:sell` shares publish's rule and is deliberately a separate action:
   * a published ad can be withdrawn, while a sale price becomes a permanent
   * line in the public history of an address. These tests are what will fail
   * if somebody later collapses the two cases back together, and the pair of
   * "same answer" assertions is what says the sharing is on purpose.
   */
  describe('recording a sale', () => {
    const sellable = { type: 'listing', id: listingA, agencyId: agencyA };

    it("denies Agency A's agent recording a sale on Agency B's listing", () => {
      const actor: Actor = {
        userId: 'agent-a',
        agencyId: agencyA,
        membershipRole: 'agent',
        listingAgentOf: [listingA, listingB],
      };
      // Named on the listing is not enough when the listing is not theirs.
      expect(can(actor, 'listing:sell', { type: 'listing', id: listingB, agencyId: agencyB })).toBe(
        false,
      );
    });

    it('denies an agent who is not named on the listing', () => {
      const actor: Actor = { userId: 'agent-a', agencyId: agencyA, membershipRole: 'agent' };
      expect(can(actor, 'listing:sell', sellable)).toBe(false);
    });

    it('allows the named listing agent and the agency owner', () => {
      const named: Actor = {
        userId: 'agent-a',
        agencyId: agencyA,
        membershipRole: 'agent',
        listingAgentOf: [listingA],
      };
      const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };
      expect(can(named, 'listing:sell', sellable)).toBe(true);
      expect(can(owner, 'listing:sell', sellable)).toBe(true);
    });

    it('answers the same as edit, for every role — not as publish any more', () => {
      /**
       * It used to mirror publish. ADR 0014 made publish the approval step,
       * admins only; recording a sale stayed with whoever works the listing,
       * because it ends a campaign rather than starting one in public.
       */
      const roles = ['owner', 'admin', 'agent', 'assistant', 'property_manager', 'read_only'] as const;
      for (const membershipRole of roles) {
        for (const listingAgentOf of [[], [listingA]]) {
          const actor: Actor = { userId: 'u', agencyId: agencyA, membershipRole, listingAgentOf };
          expect(can(actor, 'listing:sell', sellable)).toBe(can(actor, 'listing:edit', sellable));
        }
      }
    });

    it('refuses an actor with no membership at all', () => {
      expect(can({ userId: 'orphan' }, 'listing:sell', sellable)).toBe(false);
    });
  });

  /**
   * Scheduled searches belong to a person, not to an agency.
   *
   * This is the first resource in the system with that shape, and these tests
   * are what stop the next person from "fixing" the missing `isAgencyAdmin`
   * check in those two cases. See docs/adr/0011.
   */
  describe('scheduled searches', () => {
    const buyer: Actor = { userId: 'buyer-1' };
    const otherBuyer: Actor = { userId: 'buyer-2' };
    const scheduleOfBuyer1 = { type: 'schedule', id: 'sched-1', ownerId: 'buyer-1' };

    it('allows an account with no agency to create one, and refuses a signed-out actor', () => {
      expect(can(buyer, 'schedule:create', { type: 'schedule' })).toBe(true);
      expect(can({ userId: '' }, 'schedule:create', { type: 'schedule' })).toBe(false);
    });

    it('allows the owner to read their own schedule and denies another account', () => {
      expect(can(buyer, 'schedule:read', scheduleOfBuyer1)).toBe(true);
      expect(can(otherBuyer, 'schedule:read', scheduleOfBuyer1)).toBe(false);
    });

    it('allows the owner to manage their own schedule and denies another account', () => {
      expect(can(buyer, 'schedule:manage', scheduleOfBuyer1)).toBe(true);
      expect(can(otherBuyer, 'schedule:manage', scheduleOfBuyer1)).toBe(false);
    });

    /**
     * The interesting one. Everywhere else in this file an agency owner is the
     * most powerful actor there is; here they are nobody. A buyer's saved
     * search is not agency data, and no role grants it.
     */
    it('denies an agency owner any access to a consumer schedule', () => {
      const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };

      expect(can(owner, 'schedule:read', scheduleOfBuyer1)).toBe(false);
      expect(can(owner, 'schedule:manage', scheduleOfBuyer1)).toBe(false);
      // ...and still yes to their own.
      expect(can(owner, 'schedule:read', { type: 'schedule', ownerId: 'owner-a' })).toBe(true);
    });

    /**
     * A resource with no owner must not match an actor with no id. Both being
     * `undefined` compares equal, which would hand every unowned row to every
     * signed-out caller.
     */
    it('does not let an ownerless resource match an actorless request', () => {
      expect(can({ userId: '' }, 'schedule:read', { type: 'schedule' })).toBe(false);
      expect(can(buyer, 'schedule:read', { type: 'schedule' })).toBe(false);
    });
  });

  /** ADR 0080 C4: a buyer's Personal Property AI profile is theirs alone — agencies are blind to it. */
  describe('buyer profile', () => {
    it('lets a buyer read, edit and forget their own profile, and nobody else', () => {
      const own = { type: 'buyer_profile', ownerId: 'buyer-1' };
      for (const action of ['buyer_profile:read', 'buyer_profile:manage'] as const) {
        expect(can({ userId: 'buyer-1' }, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type: 'buyer_profile' })).toBe(false);
      }
    });
  });

  /** ADR 0080 C6: inspection notebooks and photos are the buyer's alone — no agency role, not a platform admin. */
  describe('inspection notes', () => {
    it('lets a buyer read and change their own notes, and nobody else', () => {
      const own = { type: 'inspection_note', ownerId: 'buyer-1' };
      for (const action of ['inspection_note:read', 'inspection_note:manage'] as const) {
        expect(can({ userId: 'buyer-1' }, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type: 'inspection_note' })).toBe(false);
      }
    });
  });

  /** ADR 0080 C7: the homes a buyer hid from Discovery are theirs alone — no agency role, not a platform admin. */
  describe('discovery hidden homes', () => {
    it('lets a buyer read and change their own hidden homes, and nobody else', () => {
      const own = { type: 'discovery_hidden', ownerId: 'buyer-1' };
      for (const action of ['discovery_hidden:read', 'discovery_hidden:manage'] as const) {
        expect(can({ userId: 'buyer-1' }, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type: 'discovery_hidden' })).toBe(false);
      }
    });
  });

  /** ADR 0080 C8: a buyer's automations, and the messages they send through the guide, are theirs alone. */
  describe('acting for the buyer', () => {
    it('lets a buyer manage their own automations and send their own messages, and nobody else', () => {
      for (const [action, type] of [['buyer_automation:read', 'buyer_automation'], ['buyer_automation:manage', 'buyer_automation'], ['guide_message:send', 'guide_message']] as const) {
        const own = { type, ownerId: 'buyer-1' };
        expect(can({ userId: 'buyer-1' }, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type })).toBe(false);
      }
    });
  });

  /** ADR 0080 C4: the addresses a buyer watches are theirs alone. */
  describe('property watch', () => {
    it('lets a buyer read and change their own watches, and nobody else', () => {
      const own = { type: 'property_watch', ownerId: 'buyer-1' };
      for (const action of ['property_watch:read', 'property_watch:manage'] as const) {
        expect(can({ userId: 'buyer-1' }, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type: 'property_watch' })).toBe(false);
      }
    });
  });

  /** ADR 0080 C4: a buyer's shortlist is theirs alone — no agency owner, no other buyer. */
  describe('shortlist', () => {
    it('lets a buyer read and change their own shortlist, and nobody else', () => {
      const own = { type: 'shortlist', ownerId: 'buyer-1' };
      for (const action of ['shortlist:read', 'shortlist:manage'] as const) {
        expect(can({ userId: 'buyer-1' }, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type: 'shortlist' })).toBe(false);
      }
    });
  });

  /** ADR 0126: Property Hub's Watchlist, Enquiries and Activity read the buyer's own trail — nobody else's, no agency. */
  describe('buyer history', () => {
    it('lets a buyer read their own trail, and nobody else', () => {
      const own = { type: 'buyer_history', ownerId: 'buyer-1' };
      expect(can({ userId: 'buyer-1' }, 'buyer_history:read', own)).toBe(true);
      expect(can({ userId: 'buyer-2' }, 'buyer_history:read', own)).toBe(false);
      expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, 'buyer_history:read', own)).toBe(false);
      expect(can({ userId: '' }, 'buyer_history:read', { type: 'buyer_history' })).toBe(false);
    });
  });

  /** The public site's bell: "read up to here" is one time on the person's own account. */
  it('lets a person move their own bell mark, and nobody else', () => {
    const own = { type: 'notification', ownerId: 'buyer-1' };
    expect(can({ userId: 'buyer-1' }, 'notification:manage_own', own)).toBe(true);
    expect(can({ userId: 'buyer-2' }, 'notification:manage_own', own)).toBe(false);
    expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, 'notification:manage_own', own)).toBe(false);
    expect(can({ userId: '' }, 'notification:manage_own', { type: 'notification' })).toBe(false);
  });

  /** ADR 0080: a buyer's consumer-skill switches are theirs alone, exactly as their schedules are. */
  describe('consumer skills', () => {
    const buyer: Actor = { userId: 'buyer-1' };
    const own = { type: 'consumer_skill', ownerId: 'buyer-1' };

    it('lets a buyer read and flip their own switches, and nobody else', () => {
      for (const action of ['consumer_skill:read', 'consumer_skill:manage'] as const) {
        expect(can(buyer, action, own)).toBe(true);
        expect(can({ userId: 'buyer-2' }, action, own)).toBe(false);
        expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, action, own)).toBe(false);
        expect(can({ userId: '' }, action, { type: 'consumer_skill' })).toBe(false);
      }
    });
  });
});

/**
 * Contacts (ADR 0018), with the user's rules of 2026-10-05: an agent fully
 * edits contacts assigned to them; one they meet only through a lead is notes
 * only; assistants and property managers follow the agent rule; read-only
 * members view and write nothing.
 */
describe('contacts', () => {
  const contactId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const member = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({
    userId,
    agencyId: agencyA,
    membershipRole,
  });
  const owner = member('owner', 'owner');
  const agent = member('agent', 'agent');
  const other = member('other', 'agent');
  const assistant = member('assistant', 'assistant');
  const pm = member('pm', 'property_manager');
  const viewer = member('viewer', 'read_only');
  const rivalOwner: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };

  const theirs = (userId: string) => ({ type: 'contact', id: contactId, agencyId: agencyA, ownerId: userId });
  const viaLead = (userId: string) => ({ type: 'contact', id: contactId, agencyId: agencyA, leadAssigneeIds: [userId] });
  const viaListing = (userId: string) => ({ type: 'contact', id: contactId, agencyId: agencyA, listingAgentIds: [userId] });
  const nobodys = { type: 'contact', id: contactId, agencyId: agencyA };
  const directory = { type: 'contact', agencyId: agencyA };

  it("never crosses agencies, even for another agency's owner", () => {
    for (const action of ['contact:read', 'contact:update', 'contact:assign', 'contact:merge', 'note:create'] as const) {
      expect(can(rivalOwner, action, { ...theirs('rival'), agencyId: agencyA })).toBe(false);
    }
    expect(can(rivalOwner, 'contact:read', directory)).toBe(false);
  });

  it('lets admins see, edit, assign and merge every contact in their agency', () => {
    for (const action of ['contact:read', 'contact:read_all', 'contact:update', 'contact:assign', 'contact:merge', 'note:create'] as const) {
      expect(can(owner, action, nobodys)).toBe(true);
    }
  });

  it('lets an agent fully edit a contact assigned to them', () => {
    expect(can(agent, 'contact:read', theirs('agent'))).toBe(true);
    expect(can(agent, 'contact:update', theirs('agent'))).toBe(true);
    expect(can(agent, 'note:create', theirs('agent'))).toBe(true);
  });

  it('gives notes only on a contact met through a lead or a listing', () => {
    for (const r of [viaLead('agent'), viaListing('agent')]) {
      expect(can(agent, 'contact:read', r)).toBe(true);
      expect(can(agent, 'note:create', r)).toBe(true);
      expect(can(agent, 'contact:update', r)).toBe(false);
    }
  });

  it("does not show an agent somebody else's contact, or nobody's", () => {
    expect(can(other, 'contact:read', theirs('agent'))).toBe(false);
    expect(can(other, 'contact:read', viaLead('agent'))).toBe(false);
    expect(can(agent, 'contact:read', nobodys)).toBe(false);
    expect(can(agent, 'note:create', nobodys)).toBe(false);
  });

  it('never lets a non-admin assign, merge or read the whole book', () => {
    for (const a of [agent, assistant, pm, viewer]) {
      expect(can(a, 'contact:assign', theirs(a.userId))).toBe(false);
      expect(can(a, 'contact:merge', theirs(a.userId))).toBe(false);
      expect(can(a, 'contact:read_all', directory)).toBe(false);
    }
  });

  it('treats assistants and property managers exactly as agents', () => {
    for (const a of [assistant, pm]) {
      expect(can(a, 'contact:create', directory)).toBe(true);
      expect(can(a, 'contact:update', theirs(a.userId))).toBe(true);
      expect(can(a, 'contact:update', viaLead(a.userId))).toBe(false);
      expect(can(a, 'note:create', viaLead(a.userId))).toBe(true);
      expect(can(a, 'contact:read', nobodys)).toBe(false);
    }
  });

  it('lets a read-only member view what an agent would, and write nothing', () => {
    expect(can(viewer, 'contact:read', directory)).toBe(true);
    expect(can(viewer, 'contact:read', theirs('viewer'))).toBe(true);
    expect(can(viewer, 'contact:read', viaLead('viewer'))).toBe(true);
    expect(can(viewer, 'contact:create', directory)).toBe(false);
    expect(can(viewer, 'contact:update', theirs('viewer'))).toBe(false);
    expect(can(viewer, 'note:create', theirs('viewer'))).toBe(false);
    expect(can(viewer, 'note:manage', { type: 'note', id: 'n', agencyId: agencyA, ownerId: 'viewer' })).toBe(false);
  });

  it('archives on the edit rule: the assignee or an admin, never read-only', () => {
    expect(can(agent, 'contact:archive', theirs('agent'))).toBe(true);
    expect(can(agent, 'contact:archive', viaLead('agent'))).toBe(false);
    expect(can(owner, 'contact:archive', nobodys)).toBe(true);
    expect(can(viewer, 'contact:archive', theirs('viewer'))).toBe(false);
    expect(can(rivalOwner, 'contact:archive', { ...nobodys })).toBe(false);
  });

  it('shows a private note to admins and its author only', () => {
    const privateNote = { type: 'note', id: 'n-p', agencyId: agencyA, ownerId: 'agent' };
    expect(can(owner, 'note:read_private', privateNote)).toBe(true);
    expect(can(agent, 'note:read_private', privateNote)).toBe(true);
    expect(can(other, 'note:read_private', privateNote)).toBe(false);
    expect(can(viewer, 'note:read_private', privateNote)).toBe(false);
    expect(can(rivalOwner, 'note:read_private', privateNote)).toBe(false);
    // Asked about the agency as a whole: only admins see every private note.
    expect(can(owner, 'note:read_private', { type: 'note', agencyId: agencyA })).toBe(true);
    expect(can(agent, 'note:read_private', { type: 'note', agencyId: agencyA })).toBe(false);
  });

  it('lets a note be changed by its author or an admin only', () => {
    const note = { type: 'note', id: 'n-1', agencyId: agencyA, ownerId: 'agent' };
    expect(can(agent, 'note:manage', note)).toBe(true);
    expect(can(other, 'note:manage', note)).toBe(false);
    expect(can(owner, 'note:manage', note)).toBe(true);
    expect(can(rivalOwner, 'note:manage', note)).toBe(false);
  });

  it('lets every member who may write record a lead by hand (ADR 0040) — never a read-only member, never in another agency', () => {
    const inbox = { type: 'lead', agencyId: agencyA };
    for (const a of [owner, agent, assistant, pm]) expect(can(a, 'lead:create', inbox)).toBe(true);
    expect(can(viewer, 'lead:create', inbox)).toBe(false);
    expect(can(rivalOwner, 'lead:create', inbox)).toBe(false);
    expect(can({ userId: 'x' }, 'lead:create', inbox)).toBe(false);
  });

  it('refuses an actor with no membership, and an id-less resource with no owner', () => {
    const outsider: Actor = { userId: 'x' };
    expect(can(outsider, 'contact:read', directory)).toBe(false);
    expect(can(outsider, 'contact:create', directory)).toBe(false);
    // An empty assignee must never match an actor whose id is also empty.
    expect(can({ ...agent, userId: '' }, 'contact:update', { ...nobodys, ownerId: '' })).toBe(false);
  });
});

/** Appointments (ADR 0019): admin all, agent own/assigned, read-only view only. */
describe('appointments', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const appt = (ownerId: string | null, createdBy: string | null = null) => ({
    type: 'appointment',
    id: 'appt-1',
    agencyId: agencyA,
    ...(ownerId ? { ownerId } : {}),
    createdBy,
  });
  const calendar = { type: 'appointment', agencyId: agencyA };

  it('shows an agent their own and the ones they booked — never another agent’s', () => {
    expect(can(agent, 'appointment:read', appt('agent'))).toBe(true);
    expect(can(agent, 'appointment:read', appt('other', 'agent'))).toBe(true);
    expect(can(other, 'appointment:read', appt('agent'))).toBe(false);
    expect(can(agent, 'appointment:read', appt(null))).toBe(false);
  });

  it('lets admins see and change the whole calendar, and nobody cross agencies', () => {
    expect(can(owner, 'appointment:read', appt('agent'))).toBe(true);
    expect(can(owner, 'appointment:update', appt('agent'))).toBe(true);
    expect(can(owner, 'appointment:read_all', calendar)).toBe(true);
    expect(can(rival, 'appointment:read', appt('rival'))).toBe(false);
    expect(can(rival, 'appointment:update', appt('rival'))).toBe(false);
  });

  it('lets only the assigned agent (or an admin) change one — not whoever booked it for them', () => {
    expect(can(agent, 'appointment:update', appt('agent'))).toBe(true);
    expect(can(agent, 'appointment:update', appt('other', 'agent'))).toBe(false);
    expect(can(other, 'appointment:update', appt('agent'))).toBe(false);
  });

  it('gives read-only members their calendar to look at and nothing to change', () => {
    expect(can(viewer, 'appointment:read', calendar)).toBe(true);
    expect(can(viewer, 'appointment:read', appt('viewer'))).toBe(true);
    expect(can(viewer, 'appointment:create', calendar)).toBe(false);
    expect(can(viewer, 'appointment:update', appt('viewer'))).toBe(false);
  });

  it('keeps booking for somebody else, and the whole calendar, to admins', () => {
    for (const a of [agent, viewer]) {
      expect(can(a, 'appointment:assign', calendar)).toBe(false);
      expect(can(a, 'appointment:read_all', calendar)).toBe(false);
    }
    expect(can(agent, 'appointment:create', calendar)).toBe(true);
  });
});

/** Integrations (ADR 0020). */
describe('integrations', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const mine = (userId: string) => ({ type: 'integration', agencyId: agencyA, integrationOwnerType: 'user' as const, ownerId: userId });
  const agencyAcct = { type: 'integration', agencyId: agencyA, integrationOwnerType: 'agency' as const, ownerId: agencyA };

  it("lets an agent manage and use only their own account — never another's", () => {
    expect(can(agent, 'integration:manage', mine('agent'))).toBe(true);
    expect(can(agent, 'integration:use', mine('agent'))).toBe(true);
    expect(can(agent, 'integration:read', mine('other'))).toBe(false);
    expect(can(agent, 'integration:use', mine('other'))).toBe(false);
    expect(can(agent, 'integration:manage', mine('other'))).toBe(false);
  });

  it("does not let even an admin use or manage a person's own account", () => {
    expect(can(owner, 'integration:use', mine('agent'))).toBe(false);
    expect(can(owner, 'integration:manage', mine('agent'))).toBe(false);
  });

  it('keeps agency accounts to owners and admins — an agent neither sees nor uses them', () => {
    expect(can(owner, 'integration:manage', agencyAcct)).toBe(true);
    expect(can(owner, 'integration:read', agencyAcct)).toBe(true);
    expect(can(owner, 'integration:use', agencyAcct)).toBe(true);
    expect(can(m('admin', 'admin'), 'integration:use', agencyAcct)).toBe(true);
    expect(can(agent, 'integration:manage', agencyAcct)).toBe(false);
    expect(can(agent, 'integration:read', agencyAcct)).toBe(false);
    expect(can(agent, 'integration:use', agencyAcct)).toBe(false);
    expect(can(viewer, 'integration:use', agencyAcct)).toBe(false);
  });

  it('never crosses agencies, even for an owner', () => {
    expect(can(rival, 'integration:read', agencyAcct)).toBe(false);
    expect(can(rival, 'integration:use', agencyAcct)).toBe(false);
    expect(can(rival, 'integration:manage', { ...agencyAcct, agencyId: agencyB })).toBe(false);
  });

  it('gives read-only members nothing to connect', () => {
    expect(can(viewer, 'integration:manage', mine('viewer'))).toBe(false);
    expect(can(viewer, 'integration:read', mine('viewer'))).toBe(true);
  });

  it('refuses an agency-level resource whose owner is not the agency', () => {
    expect(can(owner, 'integration:manage', { ...agencyAcct, ownerId: agencyB })).toBe(false);
    expect(can(agent, 'integration:use', { ...agencyAcct, ownerId: agencyB })).toBe(false);
  });
});

/** Skills (ADR 0021). */
describe('skills', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const copy = (ownerId: string) => ({ type: 'agent_skill', id: 'as-1', agencyId: agencyA, ownerId });

  it('lets any member read the platform library and their own agency’s, never another agency’s', () => {
    expect(can(agent, 'skill:read', { type: 'skill' })).toBe(true);
    expect(can(agent, 'skill:read', { type: 'skill', agencyId: agencyA })).toBe(true);
    expect(can(agent, 'skill:read', { type: 'skill', agencyId: agencyB })).toBe(false);
    expect(can({ userId: 'x' }, 'skill:read', { type: 'skill' })).toBe(false);
  });

  it('keeps curating the library to admins', () => {
    expect(can(owner, 'skill:curate', { type: 'skill', agencyId: agencyA })).toBe(true);
    expect(can(agent, 'skill:curate', { type: 'skill', agencyId: agencyA })).toBe(false);
    expect(can(rival, 'skill:curate', { type: 'skill', agencyId: agencyA })).toBe(false);
  });

  it("lets an agent manage only their own copy — not even an admin manages someone else's", () => {
    expect(can(agent, 'agent_skill:manage', copy('agent'))).toBe(true);
    expect(can(other, 'agent_skill:manage', copy('agent'))).toBe(false);
    expect(can(other, 'agent_skill:read', copy('agent'))).toBe(false);
    expect(can(owner, 'agent_skill:read', copy('agent'))).toBe(false);
    expect(can(owner, 'agent_skill:manage', copy('agent'))).toBe(false);
  });

  it('gives read-only members nothing to run', () => {
    expect(can(viewer, 'agent_skill:manage', copy('viewer'))).toBe(false);
  });
});

/** Template email (ADR 0022). */
describe('template email', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const tpl = (ownerId: string) => ({ type: 'email_template', id: 't-1', agencyId: agencyA, ownerId });
  const batch = (ownerId: string) => ({ type: 'email_batch', id: 'b-1', agencyId: agencyA, ownerId });

  it('lets agents draft and edit their own draft, and only admins approve', () => {
    expect(can(agent, 'email_template:draft', { type: 'email_template', agencyId: agencyA })).toBe(true);
    expect(can(agent, 'email_template:draft', tpl('agent'))).toBe(true);
    expect(can(other, 'email_template:draft', tpl('agent'))).toBe(false);
    expect(can(agent, 'email_template:manage', tpl('agent'))).toBe(false);
    expect(can(owner, 'email_template:manage', tpl('agent'))).toBe(true);
    expect(can(rival, 'email_template:manage', tpl('agent'))).toBe(false);
    expect(can(viewer, 'email_template:draft', { type: 'email_template', agencyId: agencyA })).toBe(false);
  });

  it("shows an agent only their own batches; admins the agency's", () => {
    expect(can(agent, 'email_batch:read', batch('agent'))).toBe(true);
    expect(can(other, 'email_batch:read', batch('agent'))).toBe(false);
    expect(can(owner, 'email_batch:read', batch('agent'))).toBe(true);
    expect(can(rival, 'email_batch:read', batch('agent'))).toBe(false);
  });

  it('lets only the agent who prepared it send it — not even an admin', () => {
    expect(can(agent, 'email_batch:send', batch('agent'))).toBe(true);
    expect(can(owner, 'email_batch:send', batch('agent'))).toBe(false);
    expect(can(other, 'email_batch:send', batch('agent'))).toBe(false);
    expect(can(owner, 'email_batch:cancel', batch('agent'))).toBe(true);
    expect(can(viewer, 'email_batch:create', { type: 'email_batch', agencyId: agencyA })).toBe(false);
  });
});

describe('assistant (ADR 0025)', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const convo = (ownerId: string) => ({ type: 'assistant_conversation', id: 'c-1', agencyId: agencyA, ownerId });

  it('opens for every active member of the agency, read-only too, and nobody else', () => {
    for (const a of [owner, agent, viewer]) expect(can(a, 'assistant:use', { type: 'assistant', agencyId: agencyA })).toBe(true);
    expect(can(rival, 'assistant:use', { type: 'assistant', agencyId: agencyA })).toBe(false);
    for (const a of [owner, agent, viewer]) expect(can(a, 'usage:read', { type: 'usage', agencyId: agencyA })).toBe(true);
    expect(can(rival, 'usage:read', { type: 'usage', agencyId: agencyA })).toBe(false);
    for (const a of [owner, agent, viewer]) expect(can(a, 'help:ask', { type: 'help', agencyId: agencyA })).toBe(true);
    expect(can(rival, 'help:ask', { type: 'help', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'x', agencyId: agencyA, membershipRole: 'owner', via: 'platform' }, 'help:ask', { type: 'help', agencyId: agencyA })).toBe(false);
    const mineAuto = { type: 'automation', agencyId: agencyA, ownerId: agent.userId };
    for (const act of ['automation:read', 'automation:manage'] as const) {
      expect(can(owner, act, mineAuto), act).toBe(true);
      expect(can(agent, act, mineAuto), act).toBe(true);
      expect(can(agent, act, { ...mineAuto, ownerId: 'someone' }), act).toBe(false);
      expect(can(rival, act, mineAuto), act).toBe(false);
    }
    expect(can(viewer, 'automation:manage', { ...mineAuto, ownerId: viewer.userId })).toBe(false);
    expect(can(agent, 'automation:create', mineAuto)).toBe(true);
    expect(can(viewer, 'automation:create', mineAuto)).toBe(false);
    const status = { type: 'automation_status', agencyId: agencyA };
    for (const a of [owner, agent, viewer]) expect(can(a, 'automation_status:read', status)).toBe(true);
    expect(can(owner, 'automation_status:read_all', status)).toBe(true);
    for (const a of [agent, viewer, rival]) expect(can(a, 'automation_status:read_all', status)).toBe(false);
    expect(can(rival, 'automation_status:read', status)).toBe(false);
    expect(can({ userId: 'x', agencyId: agencyA, membershipRole: 'owner', via: 'platform' }, 'automation_status:read', status)).toBe(false);
    expect(can({ userId: 'x', agencyId: agencyA }, 'usage:read', { type: 'usage', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'x', agencyId: agencyA, membershipRole: 'owner', via: 'platform' }, 'usage:read', { type: 'usage', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'x' }, 'assistant:use', { type: 'assistant', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'x', agencyId: agencyA }, 'assistant:use', { type: 'assistant', agencyId: agencyA })).toBe(false);
  });

  it('shows a conversation to its author only — not to an admin, not across agencies', () => {
    expect(can(agent, 'assistant_conversation:read', convo('agent'))).toBe(true);
    expect(can(viewer, 'assistant_conversation:read', convo('viewer'))).toBe(true);
    expect(can(other, 'assistant_conversation:read', convo('agent'))).toBe(false);
    expect(can(owner, 'assistant_conversation:read', convo('agent'))).toBe(false);
    expect(can(rival, 'assistant_conversation:read', { ...convo('rival') })).toBe(false);
    expect(can(agent, 'assistant_conversation:read', { type: 'assistant_conversation', agencyId: agencyA })).toBe(false);
  });

  it("a buyer's meetings on the website: their own account only, never an agency role (ADR 0032)", () => {
    const meetings = (ownerId: string) => ({ type: 'meeting', ownerId });
    expect(can({ userId: 'bea' }, 'meeting:read_own', meetings('bea'))).toBe(true);
    expect(can({ userId: 'bea' }, 'meeting:read_own', meetings('sam'))).toBe(false);
    expect(can(owner, 'meeting:read_own', { ...meetings('bea'), agencyId: agencyA })).toBe(false);
    expect(can({ userId: '' }, 'meeting:read_own', meetings(''))).toBe(false);
  });

  it('a notification: only the person it is for, read-only too — not an admin, not another agency (ADR 0032)', () => {
    const note = (ownerId: string, agencyId = agencyA) => ({ type: 'notification', id: 'n-1', agencyId, ownerId });
    for (const action of ['notification:read', 'notification:update'] as const) {
      expect(can(agent, action, note('agent'))).toBe(true);
      expect(can(viewer, action, note('viewer'))).toBe(true);
      expect(can(owner, action, note('agent'))).toBe(false);
      expect(can(other, action, note('agent'))).toBe(false);
      expect(can(rival, action, note('rival'))).toBe(false);
      expect(can({ ...agent, agencyId: agencyB }, action, note('agent'))).toBe(false);
      expect(can(agent, action, { type: 'notification', agencyId: agencyA })).toBe(false);
      expect(can({ userId: 'agent' }, action, note('agent'))).toBe(false);
    }
  });

  it('a proposed action: its author approves; an admin may see and cancel it but never approve it; read-only never decides', () => {
    const action = (ownerId: string) => ({ type: 'proposed_action', id: 'p-1', agencyId: agencyA, ownerId });
    expect(can(agent, 'proposed_action:decide', action('agent'))).toBe(true);
    expect(can(other, 'proposed_action:decide', action('agent'))).toBe(false);
    expect(can(owner, 'proposed_action:decide', action('agent'))).toBe(false);
    expect(can(viewer, 'proposed_action:decide', action('viewer'))).toBe(false);
    expect(can(rival, 'proposed_action:decide', action('rival'))).toBe(false);
    expect(can(owner, 'proposed_action:read', action('agent'))).toBe(true);
    expect(can(other, 'proposed_action:read', action('agent'))).toBe(false);
    expect(can(owner, 'proposed_action:cancel', action('agent'))).toBe(true);
    expect(can(agent, 'proposed_action:cancel', action('agent'))).toBe(true);
    expect(can(other, 'proposed_action:cancel', action('agent'))).toBe(false);
    expect(can(viewer, 'proposed_action:cancel', action('viewer'))).toBe(false);
  });
});

describe('listing:read stays inside the agency (ADR 0030 matrix finding)', () => {
  it('a member reads their own agency’s listings, never another agency’s — drafts included', () => {
    const agent: Actor = { userId: 'a', agencyId: agencyA, membershipRole: 'agent' };
    expect(can(agent, 'listing:read', { type: 'listing', id: listingA, agencyId: agencyA })).toBe(true);
    expect(can(agent, 'listing:read', { type: 'listing', id: listingB, agencyId: agencyB })).toBe(false);
    expect(can({ userId: 'x' }, 'listing:read', { type: 'listing', id: listingA, agencyId: agencyA })).toBe(false);
  });
});

describe('listing:read_all (ADR 0036 P1)', () => {
  it('owners and admins see every listing of their agency as rows; agents, viewers and other agencies do not', () => {
    const all = { type: 'listing', agencyId: agencyA };
    for (const r of ['owner', 'admin'] as const) {
      expect(can({ userId: r, agencyId: agencyA, membershipRole: r }, 'listing:read_all', all)).toBe(true);
    }
    for (const r of ['agent', 'read_only'] as const) {
      expect(can({ userId: r, agencyId: agencyA, membershipRole: r }, 'listing:read_all', all)).toBe(false);
    }
    expect(can({ userId: 'rival', agencyId: agencyB, membershipRole: 'owner' }, 'listing:read_all', all)).toBe(false);
    expect(can({ userId: 'x' }, 'listing:read_all', all)).toBe(false);
  });
});

describe('dashboards (ADR 0027)', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const admin = m('admin', 'admin');
  const agent = m('agent', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const d = (audience: 'private' | 'admins' | 'agency', ownerId = 'owner') => ({ type: 'dashboard', id: 'd1', agencyId: agencyA, ownerId, audience });

  it('only owners and admins save dashboards and see agency-wide figures', () => {
    for (const a of [owner, admin]) {
      expect(can(a, 'dashboard:create', { type: 'dashboard', agencyId: agencyA })).toBe(true);
      expect(can(a, 'report:read_agency', { type: 'report', agencyId: agencyA })).toBe(true);
    }
    for (const a of [agent, viewer, rival]) {
      expect(can(a, 'dashboard:create', { type: 'dashboard', agencyId: agencyA })).toBe(false);
      expect(can(a, 'report:read_agency', { type: 'report', agencyId: agencyA })).toBe(false);
    }
  });

  it('open questions (ADR 0042): every member who may write, in their own agency — never a read-only member or another agency', () => {
    const r = { type: 'report', agencyId: agencyA };
    for (const a of [owner, admin, agent]) expect(can(a, 'report:query', r)).toBe(true);
    for (const a of [viewer, rival, { userId: 'nobody' } as Actor]) expect(can(a, 'report:query', r)).toBe(false);
  });

  it('who may open one follows its audience, and never another agency', () => {
    expect(can(owner, 'dashboard:read', d('private'))).toBe(true);
    expect(can(admin, 'dashboard:read', d('private'))).toBe(false);
    expect(can(admin, 'dashboard:read', d('admins'))).toBe(true);
    expect(can(agent, 'dashboard:read', d('admins'))).toBe(false);
    expect(can(agent, 'dashboard:read', d('agency'))).toBe(true);
    expect(can(viewer, 'dashboard:read', d('agency'))).toBe(true);
    expect(can(rival, 'dashboard:read', { ...d('agency'), agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'x' }, 'dashboard:read', d('agency'))).toBe(false);
  });

  it('its creator or an admin manages it', () => {
    expect(can(owner, 'dashboard:manage', d('agency'))).toBe(true);
    expect(can(admin, 'dashboard:manage', d('agency'))).toBe(true);
    expect(can(agent, 'dashboard:manage', d('agency'))).toBe(false);
  });
});

describe('listing import (ADR 0029)', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const imp = (ownerId: string) => ({ type: 'listing_import', id: 'i1', agencyId: agencyA, ownerId });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  it('any writing member may start one; read-only may not', () => {
    expect(can(agent, 'listing_import:create', { type: 'listing_import', agencyId: agencyA })).toBe(true);
    expect(can(viewer, 'listing_import:create', { type: 'listing_import', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'r', agencyId: agencyB, membershipRole: 'owner' }, 'listing_import:create', { type: 'listing_import', agencyId: agencyA })).toBe(false);
  });
  it('its creator runs it; an admin may read and cancel but not run another person’s', () => {
    expect(can(agent, 'listing_import:run', imp('agent'))).toBe(true);
    expect(can(owner, 'listing_import:run', imp('agent'))).toBe(false);
    expect(can(owner, 'listing_import:read', imp('agent'))).toBe(true);
    expect(can(owner, 'listing_import:cancel', imp('agent'))).toBe(true);
    expect(can(other, 'listing_import:read', imp('agent'))).toBe(false);
    expect(can(other, 'listing_import:cancel', imp('agent'))).toBe(false);
  });
});


describe('Google reviews, step 1 (ADR 0028)', () => {
  const m = (membershipRole: Actor['membershipRole']): Actor => ({ userId: 'u', agencyId: agencyA, membershipRole });
  const place = { type: 'agency_google_place', agencyId: agencyA };
  it('only an owner or admin picks the agency’s Google listing', () => {
    expect(can(m('owner'), 'google_place:manage', place)).toBe(true);
    expect(can(m('admin'), 'google_place:manage', place)).toBe(true);
    for (const r of ['agent', 'assistant', 'property_manager', 'read_only'] as const) expect(can(m(r), 'google_place:manage', place), r).toBe(false);
  });
  it('only an owner or admin edits the agency profile (ADR 0129), and only their own agency', () => {
    const own = { type: 'agency', agencyId: agencyA };
    expect(can(m('owner'), 'agency:profile', own)).toBe(true);
    expect(can(m('admin'), 'agency:profile', own)).toBe(true);
    for (const r of ['agent', 'assistant', 'property_manager', 'read_only'] as const) expect(can(m(r), 'agency:profile', own), r).toBe(false);
    expect(can(m('owner'), 'agency:profile', { type: 'agency', agencyId: 'another-agency' })).toBe(false);
  });
  it('every member of the agency sees its reviews; nobody else does', () => {
    for (const r of ['owner', 'admin', 'agent', 'assistant', 'property_manager', 'read_only'] as const) expect(can(m(r), 'review:read', place), r).toBe(true);
    expect(can({ userId: 'u', agencyId: agencyB, membershipRole: 'owner' }, 'review:read', place)).toBe(false);
    expect(can({ userId: 'u' }, 'review:read', place)).toBe(false);
  });
});

describe('Gmail send (ADR 0026)', () => {
  const m = (membershipRole: Actor['membershipRole']): Actor => ({ userId: 'u', agencyId: agencyA, membershipRole });
  const ag = (membersMayUseAgencyGmail: boolean) => ({ type: 'agency', agencyId: agencyA, membersMayUseAgencyGmail });
  it('members send from the agency Gmail unless an admin switched it off; admins always; read-only never', () => {
    for (const r of ['agent', 'assistant', 'property_manager'] as const) {
      expect(can(m(r), 'gmail:send_as_agency', ag(true)), r).toBe(true);
      expect(can(m(r), 'gmail:send_as_agency', ag(false)), r).toBe(false);
    }
    for (const r of ['owner', 'admin'] as const) expect(can(m(r), 'gmail:send_as_agency', ag(false)), r).toBe(true);
    expect(can(m('read_only'), 'gmail:send_as_agency', ag(true))).toBe(false);
    expect(can({ userId: 'u', agencyId: agencyB, membershipRole: 'owner' }, 'gmail:send_as_agency', ag(true))).toBe(false);
  });
  it('only an owner or admin flips the switch', () => {
    expect(can(m('owner'), 'gmail:configure_agency', ag(true))).toBe(true);
    expect(can(m('admin'), 'gmail:configure_agency', ag(true))).toBe(true);
    expect(can(m('agent'), 'gmail:configure_agency', ag(true))).toBe(false);
  });
});

describe('offboarding (ADR 0030)', () => {
  const m = (membershipRole: Actor['membershipRole']): Actor => ({ userId: 'u', agencyId: agencyA, membershipRole });
  const team = { type: 'team', agencyId: agencyA };
  it('owners and admins remove members; only an owner removes an owner', () => {
    expect(can(m('owner'), 'team:manage', team)).toBe(true);
    expect(can(m('admin'), 'team:manage', team)).toBe(true);
    expect(can(m('agent'), 'team:manage', team)).toBe(false);
    expect(can(m('owner'), 'team:remove_owner', team)).toBe(true);
    for (const r of ['admin', 'agent', 'assistant', 'property_manager', 'read_only'] as const) expect(can(m(r), 'team:remove_owner', team), r).toBe(false);
    expect(can({ userId: 'u', agencyId: agencyB, membershipRole: 'owner' }, 'team:remove_owner', team)).toBe(false);
  });
});

describe('your own profile (ADR 0141)', () => {
  const m = (membershipRole: Actor['membershipRole'], userId = 'u'): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const mine = { type: 'profile', agencyId: agencyA, ownerId: 'u' };
  it('any member who may write edits their own profile, and nobody else’s', () => {
    for (const r of ['owner', 'admin', 'agent', 'assistant', 'property_manager'] as const) expect(can(m(r), 'profile:edit_own', mine), r).toBe(true);
    expect(can(m('read_only'), 'profile:edit_own', mine)).toBe(false);
    expect(can(m('admin', 'someone-else'), 'profile:edit_own', mine)).toBe(false);
    expect(can(m('agent'), 'profile:edit_own', { type: 'profile', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'u', agencyId: agencyB, membershipRole: 'agent' }, 'profile:edit_own', mine)).toBe(false);
  });
});

describe('workflows (ADR 0041 D2)', () => {
  const A = 'agency-a';
  const m = (userId: string, membershipRole: Actor['membershipRole'], agencyId = A): Actor => ({ userId, agencyId, membershipRole });
  const own = { type: 'workflow', agencyId: A, ownerId: 'agent-1' };
  it('an agent makes their own; only an owner/admin makes an agency-wide one; read-only makes none', () => {
    expect(can(m('agent-1', 'agent'), 'workflow:create', { type: 'workflow', agencyId: A })).toBe(true);
    expect(can(m('agent-1', 'agent'), 'workflow:create_agency', { type: 'workflow', agencyId: A })).toBe(false);
    expect(can(m('boss', 'admin'), 'workflow:create_agency', { type: 'workflow', agencyId: A })).toBe(true);
    expect(can(m('ro', 'read_only'), 'workflow:create', { type: 'workflow', agencyId: A })).toBe(false);
  });
  it('its owner and the agency’s admins see and manage it; another agent does not; another agency never', () => {
    expect(can(m('agent-1', 'agent'), 'workflow:read', own)).toBe(true);
    expect(can(m('agent-1', 'agent'), 'workflow:manage', own)).toBe(true);
    expect(can(m('agent-2', 'agent'), 'workflow:read', own)).toBe(false);
    expect(can(m('agent-2', 'agent'), 'workflow:manage', own)).toBe(false);
    expect(can(m('boss', 'owner'), 'workflow:manage', own)).toBe(true);
    expect(can(m('boss', 'owner', 'agency-b'), 'workflow:read', own)).toBe(false);
  });
});

describe('documents and the knowledge base (ADR 0053)', () => {
  const contactId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const m = (userId: string, membershipRole: Actor['membershipRole'], agencyId = agencyA): Actor => ({ userId, agencyId, membershipRole });
  const owner = m('owner', 'owner');
  const agent = m('agent', 'agent', agencyA);
  const listingAgent: Actor = { ...m('la', 'agent'), listingAgentOf: [listingA] };
  const viewer = m('viewer', 'read_only');
  const rival = m('rival', 'owner', agencyB);
  const theirContact = { type: 'contact', id: contactId, agencyId: agencyA, ownerId: 'agent' };
  const nobodysContact = { type: 'contact', id: contactId, agencyId: agencyA };
  const theListing = { type: 'listing', id: listingA, agencyId: agencyA };
  const doc = (uploader: string) => ({ type: 'document', agencyId: agencyA, ownerId: uploader });
  const kb = { type: 'knowledge', agencyId: agencyA };

  it('a document on a contact is a note with a file: whoever may see the contact, unless read-only', () => {
    expect(can(agent, 'document:upload', theirContact)).toBe(true);
    expect(can(owner, 'document:upload', nobodysContact)).toBe(true);
    expect(can(agent, 'document:upload', nobodysContact)).toBe(false);
    expect(can(m('viewer', 'read_only'), 'document:upload', { ...theirContact, ownerId: 'viewer' })).toBe(false);
    expect(can(rival, 'document:upload', { ...theirContact, ownerId: 'rival' })).toBe(false);
  });

  it('a document on a listing: the agents named on it, and admins', () => {
    expect(can(listingAgent, 'document:upload_listing', theListing)).toBe(true);
    expect(can(owner, 'document:upload_listing', theListing)).toBe(true);
    expect(can(agent, 'document:upload_listing', theListing)).toBe(false);
    expect(can({ ...viewer, listingAgentOf: [listingA] }, 'document:upload_listing', theListing)).toBe(false);
    expect(can({ ...rival, listingAgentOf: [listingA] }, 'document:upload_listing', theListing)).toBe(false);
  });

  it('delete and private reads: the uploader or an admin, inside the agency', () => {
    expect(can(agent, 'document:delete', doc('agent'))).toBe(true);
    expect(can(agent, 'document:delete', doc('someone-else'))).toBe(false);
    expect(can(owner, 'document:delete', doc('someone-else'))).toBe(true);
    expect(can(viewer, 'document:delete', doc('viewer'))).toBe(false);
    expect(can(agent, 'document:read_private', doc('agent'))).toBe(true);
    expect(can(agent, 'document:read_private', doc('someone-else'))).toBe(false);
    // No owner: "every private document" — admins only. This is how the list decides to narrow.
    expect(can(agent, 'document:read_private', { type: 'document', agencyId: agencyA })).toBe(false);
    expect(can(owner, 'document:read_private', { type: 'document', agencyId: agencyA })).toBe(true);
    expect(can(rival, 'document:read_private', { type: 'document', agencyId: agencyA })).toBe(false);
  });

  it('the knowledge base: every member reads it, only owners and admins change it', () => {
    for (const a of [owner, agent, viewer, m('pm', 'property_manager'), m('asst', 'assistant')]) expect(can(a, 'knowledge:read', kb)).toBe(true);
    expect(can(owner, 'knowledge:manage', kb)).toBe(true);
    expect(can(m('admin', 'admin'), 'knowledge:manage', kb)).toBe(true);
    for (const a of [agent, viewer, m('pm', 'property_manager')]) expect(can(a, 'knowledge:manage', kb)).toBe(false);
    expect(can(rival, 'knowledge:read', kb)).toBe(false);
    expect(can({ userId: 'consumer' }, 'knowledge:read', kb)).toBe(false);
  });
});

/** Phone & SMS (ADR 0070): the agency's Twilio is its owners' and admins'; a number's phone side and texts are its agent's. */
describe('phone and sms', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const admin = m('admin', 'admin');
  const sarah = m('sarah', 'agent');
  const ali = m('ali', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const agencyPhone = { type: 'phone', agencyId: agencyA };
  const sarahs = (type: string) => ({ type, agencyId: agencyA, ownerId: 'sarah' });

  it("lets only owners and admins connect the agency's Twilio and get numbers", () => {
    expect(can(owner, 'phone:manage', agencyPhone)).toBe(true);
    expect(can(admin, 'phone:manage', agencyPhone)).toBe(true);
    expect(can(sarah, 'phone:manage', agencyPhone)).toBe(false);
    expect(can(rival, 'phone:manage', agencyPhone)).toBe(false);
  });

  it('lets every member see the setup, never another agency', () => {
    expect(can(sarah, 'phone:read', agencyPhone)).toBe(true);
    expect(can(viewer, 'phone:read', agencyPhone)).toBe(true);
    expect(can(rival, 'phone:read', agencyPhone)).toBe(false);
  });

  it("lets only the agent set up their own number's phone side and text from it — not a colleague, not the owner", () => {
    expect(can(sarah, 'phone:own', sarahs('phone_number'))).toBe(true);
    expect(can(sarah, 'sms:send', sarahs('sms'))).toBe(true);
    expect(can(ali, 'phone:own', sarahs('phone_number'))).toBe(false);
    expect(can(ali, 'sms:send', sarahs('sms'))).toBe(false);
    expect(can(owner, 'phone:own', sarahs('phone_number'))).toBe(false);
    expect(can(owner, 'sms:send', sarahs('sms'))).toBe(false);
  });

  it("lets the agent and the agency's owners and admins read a number's texts, and no colleague", () => {
    expect(can(sarah, 'sms:read', sarahs('sms'))).toBe(true);
    expect(can(owner, 'sms:read', sarahs('sms'))).toBe(true);
    expect(can(admin, 'sms:read', sarahs('sms'))).toBe(true);
    expect(can(ali, 'sms:read', sarahs('sms'))).toBe(false);
    expect(can(rival, 'sms:read', sarahs('sms'))).toBe(false);
  });

  it('refuses a read-only member and the platform view anything that sends or changes', () => {
    expect(can({ ...m('viewer', 'read_only') }, 'sms:send', { type: 'sms', agencyId: agencyA, ownerId: 'viewer' })).toBe(false);
    expect(can({ ...owner, via: 'platform' }, 'phone:manage', agencyPhone)).toBe(false);
  });

  it("lets a member connect and use only their own Twilio — not a colleague's, not the owner on their behalf (ADR 0087)", () => {
    const sarahsTwilio = sarahs('phone_account');
    expect(can(sarah, 'phone:own', sarahsTwilio)).toBe(true);
    expect(can(ali, 'phone:own', sarahsTwilio)).toBe(false);
    expect(can(owner, 'phone:own', sarahsTwilio)).toBe(false);
    expect(can(admin, 'phone:own', sarahsTwilio)).toBe(false);
    expect(can(rival, 'phone:own', { ...sarahsTwilio, ownerId: 'rival' })).toBe(false);
    expect(can(viewer, 'phone:own', { type: 'phone_account', agencyId: agencyA, ownerId: 'viewer' })).toBe(false);
    // An owner has a Twilio of their own too, and the agency's is a different permission.
    expect(can(owner, 'phone:own', { type: 'phone_account', agencyId: agencyA, ownerId: 'owner' })).toBe(true);
    expect(can(sarah, 'phone:manage', agencyPhone)).toBe(false);
  });

  it("lets the agent, or an owner or admin, mark the agent's missed call handled — not a colleague (ADR 0071)", () => {
    expect(can(sarah, 'missed_call:handle', sarahs('phone_call'))).toBe(true);
    expect(can(owner, 'missed_call:handle', sarahs('phone_call'))).toBe(true);
    expect(can(ali, 'missed_call:handle', sarahs('phone_call'))).toBe(false);
    expect(can(viewer, 'missed_call:handle', { type: 'phone_call', agencyId: agencyA, ownerId: 'viewer' })).toBe(false);
    expect(can(rival, 'missed_call:handle', sarahs('phone_call'))).toBe(false);
  });
});

/** The platform skills' switches (ADR 0058): the agency's belong to its owners and admins, everyone else holds their own. */
describe('skill switches', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const owner = m('owner', 'owner');
  const admin = m('admin', 'admin');
  const agent = m('agent', 'agent');
  const other = m('other', 'agent');
  const viewer = m('viewer', 'read_only');
  const rival: Actor = { userId: 'rival', agencyId: agencyB, membershipRole: 'owner' };
  const agencys = { type: 'skill_switch', agencyId: agencyA };
  const own = (ownerId: string) => ({ type: 'skill_switch', agencyId: agencyA, ownerId });

  it("lets owners and admins flip the agency's switch, and nobody else", () => {
    expect(can(owner, 'skill_switch:manage', agencys)).toBe(true);
    expect(can(admin, 'skill_switch:manage', agencys)).toBe(true);
    expect(can(agent, 'skill_switch:manage', agencys)).toBe(false);
    expect(can(agent, 'skill_switch:read', agencys)).toBe(false);
    expect(can(rival, 'skill_switch:manage', agencys)).toBe(false);
  });

  it("lets a member flip only their own — not a colleague's, and an owner holds none of their own", () => {
    expect(can(agent, 'skill_switch:manage', own('agent'))).toBe(true);
    expect(can(other, 'skill_switch:manage', own('agent'))).toBe(false);
    expect(can(owner, 'skill_switch:manage', own('agent'))).toBe(false);
    expect(can(owner, 'skill_switch:manage', own('owner'))).toBe(false);
  });

  it('lets a read-only member see their switches but not flip them', () => {
    expect(can(viewer, 'skill_switch:read', own('viewer'))).toBe(true);
    expect(can(viewer, 'skill_switch:manage', own('viewer'))).toBe(false);
  });

  it('refuses a platform view (read only) a switch', () => {
    expect(can({ ...owner, via: 'platform' }, 'skill_switch:manage', agencys)).toBe(false);
  });
});

/** ADR 0064: the agency sets the commission — an agent sees it on their deal and cannot change it. */
describe('deal commission', () => {
  const m = (userId: string, membershipRole: Actor['membershipRole']): Actor => ({ userId, agencyId: agencyA, membershipRole });
  const res = { type: 'deal', agencyId: agencyA };
  it('is owners’ and admins’ only, in their own agency', () => {
    expect(can(m('o', 'owner'), 'deal:commission', res)).toBe(true);
    expect(can(m('a', 'admin'), 'deal:commission', res)).toBe(true);
    expect(can(m('g', 'agent'), 'deal:commission', res)).toBe(false);
    expect(can(m('v', 'read_only'), 'deal:commission', res)).toBe(false);
    expect(can({ userId: 'r', agencyId: agencyB, membershipRole: 'owner' }, 'deal:commission', res)).toBe(false);
    expect(can({ ...m('o', 'owner'), via: 'platform' }, 'deal:commission', res)).toBe(false);
  });
});

/** ADR 0104: every member may download what they can see; the rows are narrowed by `*:read_all`, not here. */
describe('data export', () => {
  const m = (membershipRole: Actor['membershipRole']): Actor => ({ userId: 'u', agencyId: agencyA, membershipRole });
  const res = { type: 'agency', agencyId: agencyA };
  it('is every member of the agency, and only theirs', () => {
    for (const role of ['owner', 'admin', 'agent', 'assistant', 'property_manager', 'read_only'] as const) expect(can(m(role), 'data:export', res)).toBe(true);
    expect(can({ userId: 'u', agencyId: agencyA }, 'data:export', res)).toBe(false);
    expect(can({ userId: 'r', agencyId: agencyB, membershipRole: 'owner' }, 'data:export', res)).toBe(false);
  });
  it('is never a platform view: a platform admin does not bulk-download an agency', () => {
    expect(can({ ...m('owner'), via: 'platform' }, 'data:export', res)).toBe(false);
  });
});

describe('the social inbox (ADR 0115)', () => {
  const agency = 'agency-social';
  const member = (membershipRole: Actor['membershipRole'], agencyId = agency): Actor => ({ userId: `u-${membershipRole}`, agencyId, membershipRole });
  const inbox = { type: 'social', agencyId: agency };

  it('owners and admins read it and connect Pages, and set up ad audiences (ADR 0116); nobody else does', () => {
    for (const action of ['social:read', 'social:manage', 'social:reply', 'adtech:manage'] as const) {
      expect(can(member('owner'), action, inbox)).toBe(true);
      expect(can(member('admin'), action, inbox)).toBe(true);
      for (const role of ['agent', 'assistant', 'property_manager', 'read_only'] as const) expect(can(member(role), action, inbox)).toBe(false);
    }
  });

  it('never across agencies, never without a membership', () => {
    expect(can(member('owner', 'other-agency'), 'social:read', inbox)).toBe(false);
    expect(can(member('admin', 'other-agency'), 'adtech:manage', { type: 'adtech', agencyId: agency })).toBe(false);
    expect(can({ userId: 'nobody' }, 'social:read', inbox)).toBe(false);
    expect(can(member('admin', 'other-agency'), 'social:reply', inbox)).toBe(false);
    expect(can(member('owner'), 'social:manage', { type: 'social' })).toBe(false);
  });
});

describe('social posts (ADR 0117)', () => {
  const agency = 'agency-posts';
  const member = (membershipRole: Actor['membershipRole'], userId = `u-${membershipRole}`, agencyId = agency): Actor => ({ userId, agencyId, membershipRole });
  const mine = (a: Actor) => ({ type: 'social_post', agencyId: agency, ownerId: a.userId });
  const theirs = { type: 'social_post', agencyId: agency, ownerId: 'someone-else' };

  it('any member who may write drafts a post; a read-only member does not', () => {
    for (const role of ['owner', 'admin', 'agent', 'assistant', 'property_manager'] as const) expect(can(member(role), 'social_post:create', { type: 'social_post', agencyId: agency })).toBe(true);
    expect(can(member('read_only'), 'social_post:create', { type: 'social_post', agencyId: agency })).toBe(false);
  });

  it('the author reads and manages their own; owners and admins every post; an agent never someone else’s', () => {
    const agent = member('agent');
    expect(can(agent, 'social_post:read', mine(agent))).toBe(true);
    expect(can(agent, 'social_post:manage', mine(agent))).toBe(true);
    expect(can(agent, 'social_post:read', theirs)).toBe(false);
    expect(can(agent, 'social_post:manage', theirs)).toBe(false);
    for (const role of ['owner', 'admin'] as const) {
      expect(can(member(role), 'social_post:read', theirs)).toBe(true);
      expect(can(member(role), 'social_post:manage', theirs)).toBe(true);
    }
    // A read-only member who wrote one (before being made read-only) may see it, not send it.
    const ro = member('read_only');
    expect(can(ro, 'social_post:read', mine(ro))).toBe(true);
    expect(can(ro, 'social_post:manage', mine(ro))).toBe(false);
  });

  it('never across agencies, never an agency Page for an agent, never a write from a platform view', () => {
    const other = member('owner', 'u-x', 'other-agency');
    expect(can(other, 'social_post:read', theirs)).toBe(false);
    expect(can(other, 'social_post:manage', theirs)).toBe(false);
    expect(can(member('agent'), 'social:manage', { type: 'social', agencyId: agency })).toBe(false);
    const view: Actor = { ...member('owner'), via: 'platform' };
    expect(can(view, 'social_post:read', theirs)).toBe(true);
    expect(can(view, 'social_post:manage', theirs)).toBe(false);
    expect(can(view, 'social_post:create', { type: 'social_post', agencyId: agency })).toBe(false);
    expect(can({ userId: 'nobody' }, 'social_post:read', theirs)).toBe(false);
  });
});


describe('reviews (ADR 0128)', () => {
  const buyer: Actor = { userId: 'buyer-1' };
  const review = (over: Record<string, unknown> = {}) => ({ type: 'review', agencyId: agencyA, ownerId: 'buyer-1', emailVerified: true, selfReview: false, ...over });

  it('a signed-in buyer with a verified email may review; unverified, someone else, or their own agency may not', () => {
    expect(can(buyer, 'review:create', review())).toBe(true);
    expect(can(buyer, 'review:create', review({ emailVerified: false }))).toBe(false);
    expect(can(buyer, 'review:create', review({ emailVerified: undefined }))).toBe(false);
    expect(can(buyer, 'review:create', review({ selfReview: true }))).toBe(false);
    expect(can(buyer, 'review:create', review({ ownerId: 'someone-else' }))).toBe(false);
    expect(can({ userId: '' }, 'review:create', review({ ownerId: '' }))).toBe(false);
  });

  it('only the author edits or deletes a review', () => {
    expect(can(buyer, 'review:manage_own', review())).toBe(true);
    const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };
    expect(can(owner, 'review:manage_own', review())).toBe(false);
  });

  it('the reviewed agent and the agency owners and admins reply; another agent or agency does not', () => {
    const reply = { type: 'review', agencyId: agencyA, ownerId: 'agent-a' };
    expect(can({ userId: 'agent-a', agencyId: agencyA, membershipRole: 'agent' }, 'review:reply', reply)).toBe(true);
    expect(can({ userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' }, 'review:reply', reply)).toBe(true);
    expect(can({ userId: 'admin-a', agencyId: agencyA, membershipRole: 'admin' }, 'review:reply', { type: 'review', agencyId: agencyA })).toBe(true);
    expect(can({ userId: 'agent-2', agencyId: agencyA, membershipRole: 'agent' }, 'review:reply', reply)).toBe(false);
    expect(can({ userId: 'owner-b', agencyId: agencyB, membershipRole: 'owner' }, 'review:reply', reply)).toBe(false);
  });

  it('nobody in an agency may hide a review; a platform admin may, but not through a view of an agency', () => {
    const owner: Actor = { userId: 'owner-a', agencyId: agencyA, membershipRole: 'owner' };
    expect(can(owner, 'review:hide', { type: 'review', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'pa', platformAdmin: true }, 'review:hide', { type: 'review', agencyId: agencyA })).toBe(true);
    expect(can({ userId: 'pa', platformAdmin: true, via: 'platform', agencyId: agencyA, membershipRole: 'owner' }, 'review:hide', { type: 'review', agencyId: agencyA })).toBe(false);
    expect(can({ userId: 'pa', platformAdmin: true, via: 'platform', agencyId: agencyA, membershipRole: 'owner' }, 'review:reply', { type: 'review', agencyId: agencyA })).toBe(false);
  });

  it('members read their agency reviews in the console; anyone signed in may report', () => {
    expect(can({ userId: 'agent-a', agencyId: agencyA, membershipRole: 'agent' }, 'review:read', { type: 'review', agencyId: agencyA })).toBe(true);
    expect(can({ userId: 'agent-b', agencyId: agencyB, membershipRole: 'agent' }, 'review:read', { type: 'review', agencyId: agencyA })).toBe(false);
    expect(can(buyer, 'review:report', { type: 'review' })).toBe(true);
    expect(can({ userId: '' }, 'review:report', { type: 'review' })).toBe(false);
  });
});

describe('ADR 0145: the owner-only HR vault', () => {
  const a = '11111111-1111-1111-1111-111111111111';
  const b = '22222222-2222-2222-2222-222222222222';
  const who = (membershipRole: 'owner' | 'admin' | 'agent' | 'assistant' | 'read_only' | 'property_manager') => ({ userId: 'u', agencyId: a, membershipRole });
  it('the owner reads and writes it; an admin only with HR access; nobody else', () => {
    for (const action of ['hr:read', 'hr:write'] as const) {
      expect(can(who('owner'), action, { type: 'hr', agencyId: a })).toBe(true);
      expect(can(who('admin'), action, { type: 'hr', agencyId: a })).toBe(false);
      expect(can(who('admin'), action, { type: 'hr', agencyId: a, hrAccess: true })).toBe(true);
      for (const r of ['agent', 'assistant', 'read_only', 'property_manager'] as const) expect(can(who(r), action, { type: 'hr', agencyId: a, hrAccess: true })).toBe(false);
      expect(can(who('owner'), action, { type: 'hr', agencyId: b, hrAccess: true })).toBe(false);
    }
  });
  it('only an owner gives or takes back an admin\'s HR access', () => {
    expect(can(who('owner'), 'hr:delegate', { type: 'hr', agencyId: a })).toBe(true);
    expect(can(who('admin'), 'hr:delegate', { type: 'hr', agencyId: a, hrAccess: true })).toBe(false);
    expect(can(who('owner'), 'hr:delegate', { type: 'hr', agencyId: b })).toBe(false);
  });
});

describe('read-only never changes a listing or a lead, even one that is theirs (they look and never touch)', () => {
  const a = '11111111-1111-1111-1111-111111111111';
  const viewer = { userId: 'u-view', agencyId: a, membershipRole: 'read_only' as const, listingAgentOf: ['l-1'] };
  const agent = { userId: 'u-agent', agencyId: a, membershipRole: 'agent' as const, listingAgentOf: ['l-1'] };
  it('named on the listing: may read it, may not edit, submit or sell it', () => {
    expect(can(viewer, 'listing:read', { type: 'listing', id: 'l-1', agencyId: a })).toBe(true);
    for (const action of ['listing:edit', 'listing:submit', 'listing:sell'] as const) {
      expect(can(viewer, action, { type: 'listing', id: 'l-1', agencyId: a })).toBe(false);
      expect(can(agent, action, { type: 'listing', id: 'l-1', agencyId: a })).toBe(true);
    }
  });
  it('assigned the lead, or its listing’s agent: may read it, may not update it or write to the buyer', () => {
    const assigned = { type: 'lead', id: 'd-1', agencyId: a, ownerId: 'u-view', listingId: 'l-1' };
    expect(can(viewer, 'lead:read', assigned)).toBe(true);
    for (const action of ['lead:update', 'mail:send'] as const) {
      expect(can(viewer, action, assigned)).toBe(false);
      expect(can(viewer, action, { ...assigned, ownerId: undefined })).toBe(false);
      expect(can(agent, action, { ...assigned, ownerId: 'u-agent' })).toBe(true);
    }
  });
});
