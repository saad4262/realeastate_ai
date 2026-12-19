import Link from 'next/link';
import { articleCount, BUYER_HELP } from '@repo/core/help/buyer';
import { Icon } from '../../components/icons';
import { helpIcon } from '../../components/help/help-icons';
import { HelpSearch } from '../../components/help/help-search';

/** The help centre's front page: a search box and every collection. Static: nothing on it depends on who is looking. */
export default function HelpHome() {
  return (
    <div className="mx-auto w-full max-w-[64rem] px-5 pb-20 pt-12 sm:pt-16">
      <h1 className="text-center font-display text-headline-xl text-ink">Hi, how can we help?</h1>
      <div className="mx-auto mt-6 max-w-[36rem]">
        <HelpSearch />
      </div>
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {BUYER_HELP.map((c) => (
          <li key={c.slug}>
            <Link
              href={`/help/${c.slug}`}
              className="flex h-full flex-col items-center rounded-2xl border border-line-subtle bg-card px-6 py-7 text-center transition hover:border-line-strong hover:shadow-sm"
            >
              <Icon name={helpIcon(c.icon)} className="size-6 text-ink" />
              <span className="mt-3 text-title-sm text-ink">{c.title}</span>
              <span className="mt-1.5 text-body-sm text-ink-soft">{c.blurb}</span>
              <span className="mt-auto pt-5 text-label-md font-normal text-ink-faint">{articleCount(c)} articles</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
