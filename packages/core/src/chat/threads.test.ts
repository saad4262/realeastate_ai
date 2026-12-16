import { describe, expect, it } from 'vitest';
import { can, type Actor } from '../permissions';
import { CHAT_RETENTION_DAYS, ownsThread, renameThread, titleFrom, toModelTurns, type ChatOwner, type StoredTurn } from './threads';

const me: Actor = { userId: 'buyer-1' };
const someoneElse: Actor = { userId: 'buyer-2' };
const mine = { type: 'chat', id: 'thread-1', ownerId: 'buyer-1' };

/**
 * A saved conversation says where somebody wants to live and what they can
 * spend, in their own words. These are the tests that say who may read it.
 */
describe('chat permissions', () => {
  it('lets the owner read and write their own thread, and nobody else', () => {
    expect(can(me, 'chat:read', mine)).toBe(true);
    expect(can(me, 'chat:write', mine)).toBe(true);

    expect(can(someoneElse, 'chat:read', mine)).toBe(false);
    expect(can(someoneElse, 'chat:write', mine)).toBe(false);
  });

  /**
   * The same line the saved searches hold. An agency owner is the most
   * powerful actor everywhere else in `can()`; here they are nobody.
   */
  it('denies an agency owner any access to a consumer conversation', () => {
    const owner: Actor = {
      userId: 'owner-a',
      agencyId: '11111111-1111-1111-1111-111111111111',
      membershipRole: 'owner',
    };

    expect(can(owner, 'chat:read', mine)).toBe(false);
    expect(can(owner, 'chat:write', mine)).toBe(false);
    expect(can(owner, 'chat:read', { type: 'chat', ownerId: 'owner-a' })).toBe(true);
  });

  /** Both `undefined` compares equal, which would hand every ownerless row away. */
  it('does not let an ownerless thread match an actorless request', () => {
    expect(can({ userId: '' }, 'chat:read', { type: 'chat' })).toBe(false);
    expect(can(me, 'chat:read', { type: 'chat' })).toBe(false);
  });
});

/**
 * ADR 0112: signed out, the browser's visitor cookie owns the chats it started, until an account claims them.
 * The cookie is the visitor's only credential, so these are the tests that keep one browser out of another's chats.
 */
describe('visitor chat ownership', () => {
  const V1 = '11111111-1111-4111-8111-111111111111';
  const V2 = '22222222-2222-4222-8222-222222222222';
  const visitorThread = { id: 'thread-v', userId: null, visitorId: V1 };
  const claimed = { id: 'thread-c', userId: 'buyer-1', visitorId: V1 };

  it('the browser that started it may read and write it, and no other browser', () => {
    expect(ownsThread({ visitorId: V1 }, visitorThread, 'chat:read')).toBe(true);
    expect(ownsThread({ visitorId: V1 }, visitorThread, 'chat:write')).toBe(true);
    expect(ownsThread({ visitorId: V2 }, visitorThread, 'chat:read')).toBe(false);
    expect(ownsThread({ visitorId: '' }, { ...visitorThread, visitorId: '' }, 'chat:read')).toBe(false);
  });

  it('once an account claims it, the cookie alone no longer opens it (the next person on a shared browser)', () => {
    expect(ownsThread({ visitorId: V1 }, claimed, 'chat:read')).toBe(false);
    expect(ownsThread(me, claimed, 'chat:read')).toBe(true);
    expect(ownsThread(someoneElse, claimed, 'chat:read')).toBe(false);
  });

  it('no account owns a thread that is still a visitor\'s', () => {
    expect(ownsThread(me, visitorThread, 'chat:read')).toBe(false);
    expect(ownsThread({ userId: '' }, visitorThread, 'chat:write')).toBe(false);
  });
});

describe('titleFrom', () => {
  it('names a thread after the first thing the person said', () => {
    expect(titleFrom('  a house to rent in Pakenham  ')).toBe('a house to rent in Pakenham');
  });

  it('collapses whitespace and truncates a long opening', () => {
    expect(titleFrom('a\n\nhouse   to rent')).toBe('a house to rent');

    const long = 'x'.repeat(200);
    const title = titleFrom(long);
    expect(title).toHaveLength(58);
    expect(title.endsWith('…')).toBe(true);
  });

  it('never produces an empty name', () => {
    expect(titleFrom('   ')).toBe('New conversation');
  });
});

describe('retention', () => {
  /**
   * APP 11.2. The number is asserted so that changing it is a deliberate
   * edit to a test rather than a quiet edit to a constant.
   */
  it('is 90 days', () => {
    expect(CHAT_RETENTION_DAYS).toBe(90);
  });
});

describe('toModelTurns', () => {
  const turn = (over: Partial<StoredTurn> = {}): StoredTurn => ({
    id: 'm1',
    role: 'assistant',
    text: 'Here are three near the station.',
    searches: [{ query: { suburb: 'Pakenham' }, matched: 3, shown: 3 }],
    resultsFrame: {
      listings: [{ id: 'l1', priceDisplay: '$780,000', address: '12 Example St' }],
    },
    salesFrame: {
      sales: [{ listingId: 'l2', price: '$612,500', address: '4 Sold Ct' }],
    },
    deepLink: '/search?suburb=Pakenham',
    pageLinks: null,
    createdAt: new Date('2026-09-26T00:00:00Z'),
    ...over,
  });

  /**
   * The reason storing a transcript is safe at all.
   *
   * A tool result is the only legitimate source of a price (#4), and
   * `chatRequestSchema` refuses one from a client for exactly that reason.
   * A replayed transcript must not become a second source — so the stored
   * listings never go back to the model. Break the `.map` below to include
   * `resultsFrame` and this is what goes red.
   */
  it('drops the stored listings, so a replay cannot carry a price', () => {
    const [projected] = toModelTurns([turn()]);

    expect(projected).toEqual({
      role: 'assistant',
      text: 'Here are three near the station.',
      searches: [{ query: { suburb: 'Pakenham' }, matched: 3, shown: 3 }],
    });

    // Belt and braces: no price survives anywhere in the payload.
    expect(JSON.stringify(projected)).not.toContain('780,000');
    expect(JSON.stringify(projected)).not.toContain('priceDisplay');
    // Sold prices are stored for display too, and are dropped the same way.
    expect(JSON.stringify(projected)).not.toContain('612,500');
  });

  it('keeps only the keys chatRequestSchema accepts', () => {
    const [projected] = toModelTurns([turn()]);
    expect(Object.keys(projected ?? {}).sort()).toEqual(['role', 'searches', 'text']);
  });

  /** The client sends at most 12; a stored thread must not send more. */
  it('caps the replay at twelve turns, keeping the most recent', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      turn({ id: `m${i}`, text: `turn ${i}` }),
    );
    const projected = toModelTurns(many);

    expect(projected).toHaveLength(12);
    expect(projected[projected.length - 1]?.text).toBe('turn 29');
  });
});

describe('renaming a chat', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  const row = { id: ID, userId: 'buyer-1', visitorId: null };
  /** One stored thread; `set` collects what would be written. */
  const fake = (stored: object[] = [row]) => {
    const set: { title: string }[] = [];
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => stored }) }) }),
      update: () => ({ set: (v: { title: string }) => (set.push(v), { where: async () => undefined }) }),
    } as unknown as Parameters<typeof renameThread>[0];
    return { db, set };
  };

  it('its owner may, and the name is tidied', async () => {
    const { db, set } = fake();
    expect(await renameThread(db, me, ID, '  Homes   for mum ')).toBe('Homes for mum');
    expect(set[0]?.title).toBe('Homes for mum');
  });

  it('another account, a visitor, a missing row and a bad id all read as missing, and nothing is written', async () => {
    const cases: [ChatOwner, object[], string][] = [[someoneElse, [row], ID], [{ visitorId: ID }, [row], ID], [me, [], ID], [me, [row], 'nope']];
    for (const [who, stored, id] of cases) {
      const { db, set } = fake(stored);
      await expect(renameThread(db, who, id, 'Mine now')).rejects.toMatchObject({ code: 'not_found' });
      expect(set).toEqual([]);
    }
  });

  it('a name is 1 to 80 characters', async () => {
    for (const bad of ['   ', 'x'.repeat(81)]) await expect(renameThread(fake().db, me, ID, bad)).rejects.toMatchObject({ code: 'invalid' });
  });
});
