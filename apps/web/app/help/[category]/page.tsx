import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { articleCount, BUYER_HELP, buyerArticleHref, findBuyerCategory } from '@repo/core/help/buyer';
import { Glyph, Icon } from '../../../components/icons';
import { helpIcon } from '../../../components/help/help-icons';
import { HelpSearch } from '../../../components/help/help-search';

export const dynamicParams = false;
export const generateStaticParams = () => BUYER_HELP.map((c) => ({ category: c.slug }));

type Params = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = findBuyerCategory((await params).category);
  return c ? { title: c.title, description: c.blurb } : {};
}

/** One collection: its sections, each a card of article rows. */
export default async function HelpCategory({ params }: Params) {
  const c = findBuyerCategory((await params).category);
  if (!c) notFound();

  return (
    <div className="mx-auto w-full max-w-[48rem] px-5 pb-20 pt-6">
      <HelpSearch compact />
      <nav aria-label="Breadcrumb" className="mt-6 flex items-center gap-1.5 text-body-sm text-ink-soft">
        <Link href="/help" className="hover:text-ink">
          All Collections
        </Link>
        <Glyph name="chevron_right" className="size-4 text-ink-faint" />
        <span className="text-ink">{c.title}</span>
      </nav>
      <Icon name={helpIcon(c.icon)} className="mt-6 size-7 text-ink" />
      <h1 className="mt-3 font-display text-headline-lg text-ink">{c.title}</h1>
      <p className="mt-1 text-body-md text-ink-soft">{c.blurb}</p>
      <p className="mt-1 text-body-sm text-ink-faint">{articleCount(c)} articles</p>

      <div className="mt-8 space-y-6">
        {c.sections.map((s) => (
          <section key={s.title} className="overflow-hidden rounded-2xl border border-line-subtle">
            <h2 className="border-b border-line-subtle px-5 py-4 font-display text-headline-md text-ink">{s.title}</h2>
            <ul>
              {s.articles.map((a) => (
                <li key={a.slug}>
                  <Link href={buyerArticleHref(c.slug, a.slug)} className="flex items-center justify-between gap-4 px-5 py-3.5 text-body-md text-ink hover:bg-hover">
                    {a.title}
                    <Glyph name="chevron_right" className="size-5 text-ink-faint" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
