import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_NAV } from './account-nav';

/** The account page's tiles (2026-12-08): every item is a real page, and every page under /account is in the menu. */
const ACCOUNT_DIR = join(__dirname, '..', 'app', '(workspace)', 'account');
// Reached from elsewhere on purpose: delete from the overview's Security card; tasks and automations only lead to the
// Scheduled tasks chat (ADR 0115), and shortlist to Property Hub, which the menu links.
const NOT_IN_MENU = new Set(['delete', 'tasks', 'automations', 'shortlist']);

describe('the account menu', () => {
  const hrefs = ACCOUNT_NAV.flatMap((g) => g.items.map((i) => i.href)).filter((h) => h.startsWith('/account'));

  it('every item opens a page that exists, once', () => {
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs) expect(existsSync(join(ACCOUNT_DIR, href.replace(/^\/account\/?/, ''), 'page.tsx')), href).toBe(true);
  });

  it('every page under /account is in the menu, so a new one cannot be left unfindable', () => {
    const pages = readdirSync(ACCOUNT_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !NOT_IN_MENU.has(d.name) && existsSync(join(ACCOUNT_DIR, d.name, 'page.tsx')))
      .map((d) => `/account/${d.name}`);
    expect(pages.filter((p) => !hrefs.includes(p))).toEqual([]);
  });
});
