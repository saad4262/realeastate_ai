import Link from 'next/link';

/** A sidebar page's title, underlined as the reference draws it, and its tabs as pills (2026-12-14). */
export function PageHead({ title, tabs = [] }: { title: string; tabs?: { href: string; label: string; active: boolean }[] }) {
  return (
    <header className="mb-6">
      <h1 className="m-0 inline-block border-b-2 border-ink pb-2 font-[family-name:var(--font-heading,var(--font-display))] text-[1.375rem] font-[number:var(--heading-weight,500)] tracking-tight text-ink">
        {title}
      </h1>
      {tabs.length ? (
      <nav aria-label={`${title} sections`} className="mt-4 flex flex-wrap gap-0.5">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
              tab.active ? 'bg-brand-soft font-medium text-brand-deep' : 'text-ink-soft hover:bg-sunken hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      ) : null}
    </header>
  );
}
