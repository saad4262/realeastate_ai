import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BUYER_HELP, buyerArticleHref, buyerHelpHrefs, findBuyerArticle } from '@repo/core/help/buyer';
import { Glyph } from '../../../../components/icons';
import { HelpMarkdown } from '../../../../components/help/help-markdown';
import { HelpSearch } from '../../../../components/help/help-search';
import { AskHelpButton } from '../../../../components/help/help-chat';

export const dynamicParams = false;
export const generateStaticParams = () => BUYER_HELP.flatMap((c) => c.sections.flatMap((s) => s.articles.map((a) => ({ category: c.slug, article: a.slug }))));

type Params = { params: Promise<{ category: string; article: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { category, article } = await params;
  const hit = findBuyerArticle(category, article);
  return hit ? { title: hit.article.title, description: hit.article.summary } : {};
}

/** One article, its place in the help centre, the others beside it, and a way into the help chat. */
export default async function HelpArticle({ params }: Params) {
  const { category, article } = await params;
  const hit = findBuyerArticle(category, article);
  if (!hit) notFound();
  const { category: c, section, article: a } = hit;
  const related = section.articles.filter((x) => x.slug !== a.slug).slice(0, 4);

  return (
    <div className="mx-auto w-full max-w-[48rem] px-5 pb-20 pt-6">
      <HelpSearch compact />
      <nav aria-label="Breadcrumb" className="mt-6 flex flex-wrap items-center gap-1.5 text-body-sm text-ink-soft">
        <Link href="/help" className="hover:text-ink">
          All Collections
        </Link>
        <Glyph name="chevron_right" className="size-4 text-ink-faint" />
        <Link href={`/help/${c.slug}`} className="hover:text-ink">
          {c.title}
        </Link>
        <Glyph name="chevron_right" className="size-4 text-ink-faint" />
        <span className="text-ink">{section.title}</span>
      </nav>

      <article className="mt-6">
        <h1 className="font-display text-headline-xl text-ink">{a.title}</h1>
        <p className="mt-2 text-body-lg text-ink-soft">{a.summary}</p>
        <HelpMarkdown text={a.body} allowed={buyerHelpHrefs()} className="mt-8 space-y-4 text-body-lg text-copy" />
      </article>

      {related.length ? (
        <section className="mt-12 overflow-hidden rounded-2xl border border-line-subtle">
          <h2 className="border-b border-line-subtle px-5 py-4 font-display text-headline-md text-ink">Related Articles</h2>
          <ul>
            {related.map((r) => (
              <li key={r.slug}>
                <Link href={buyerArticleHref(c.slug, r.slug)} className="flex items-center justify-between gap-4 px-5 py-3.5 text-body-md text-ink hover:bg-hover">
                  {r.title}
                  <Glyph name="chevron_right" className="size-5 text-ink-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-10 rounded-2xl bg-panel px-6 py-6 text-center">
        <p className="text-title-sm text-ink">Still need help?</p>
        <p className="mt-1 text-body-sm text-ink-soft">Ask the help assistant. It knows every page of the site.</p>
        <AskHelpButton className="mt-4" />
      </div>
    </div>
  );
}
