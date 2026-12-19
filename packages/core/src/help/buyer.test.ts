import { describe, expect, it } from 'vitest';
import { parseHelpReply } from './pages';
import { allBuyerArticles, BUYER_HELP, buildBuyerHelpGuide, buyerHelpHrefs, buyerHelpPageContext, findBuyerArticle, searchBuyerHelp } from './buyer';

/** The buyer help centre and its bot read the same articles. */
describe('buyer help', () => {
  it('every link in an article is one the pages and the bot may use', () => {
    const allowed = buyerHelpHrefs();
    const broken = BUYER_HELP.flatMap((c) =>
      c.sections.flatMap((s) =>
        s.articles.flatMap((a) => [...a.body.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)/g)].filter((m) => !allowed.has(m[2]!)).map((m) => `${c.slug}/${a.slug}: ${m[2]}`)),
      ),
    );
    expect(broken).toEqual([]);
  });

  it('no two collections, and no two articles in one collection, share a slug', () => {
    expect(new Set(BUYER_HELP.map((c) => c.slug)).size).toBe(BUYER_HELP.length);
    const hrefs = allBuyerArticles().map((a) => a.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('finds an article by its words, title matches first, and nothing for nothing', () => {
    expect(searchBuyerHelp('forgot password')[0]!.href).toBe('/help/account/forgot-password');
    expect(searchBuyerHelp('dark')[0]!.href).toBe('/help/settings-appearance/dark-mode');
    expect(searchBuyerHelp(' ')).toEqual([]);
    expect(searchBuyerHelp('zzqx')).toEqual([]);
  });

  it('the guide holds every article and its link', () => {
    const guide = buildBuyerHelpGuide();
    for (const a of allBuyerArticles()) expect(guide).toContain(a.href);
    expect(guide).toBe(buildBuyerHelpGuide());
    expect(guide).not.toMatch(/20\d\d/);
  });

  it('names the help page the person is on, and nothing off the help centre', () => {
    expect(buyerHelpPageContext('/help')!.name).toContain('front page');
    expect(buyerHelpPageContext('/help/account?x=1')!.name).toContain('Account');
    expect(buyerHelpPageContext('/help/account/sign-in/')!.name).toContain('How do I sign in?');
    expect(buyerHelpPageContext('/help/account/nope')).toBeNull();
    expect(buyerHelpPageContext('/account/hub')).toBeNull();
  });

  it('an answer links only to known pages', () => {
    const allowed = buyerHelpHrefs();
    const parts = parseHelpReply('Open [Property Hub](/account/hub) or [evil](https://evil.example).', allowed);
    expect(parts.filter((p) => p.href).map((p) => p.href)).toEqual(['/account/hub']);
    expect(findBuyerArticle('account', 'sign-in')!.section.title).toBe('Signing up and in');
  });
});
