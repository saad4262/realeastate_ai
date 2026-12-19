import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { HelpChat } from '../../components/help/help-chat';
import styles from './help.module.css';

export const metadata: Metadata = {
  title: { default: 'Help Center — Property Platform', template: '%s — Property Platform Help' },
  description: 'How to use Property Platform: searching, the AI guide, your account, saved homes, alerts and more.',
};

/** The help centre's own chrome (opened in a new tab from the account menu): a plain header, the page, and the help chat. */
export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${styles.root} flex min-h-dvh flex-col bg-card text-ink`}>
      <header className="border-b border-line-subtle">
        <div className="mx-auto flex h-16 w-full max-w-[64rem] items-center justify-between gap-4 px-5">
          <Link href="/help" className="flex items-center gap-2 font-display text-headline-md text-ink">
            <Icon name="home" className="size-5" />
            Property Platform
            <span className="hidden border-l border-line pl-2 text-body-md font-normal text-ink-soft sm:inline">Help Center</span>
          </Link>
          <Link href="/" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-body-sm font-semibold text-ink hover:border-line-strong">
            <Icon name="arrowLeft" className="size-4" />
            <span>
              Back<span className="hidden sm:inline"> to the site</span>
            </span>
          </Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line-subtle py-6 text-center text-body-sm text-ink-faint">
        <Link href="/terms-of-service" className="hover:text-ink">
          Terms of service
        </Link>
        <span className="mx-2" aria-hidden>
          ·
        </span>
        <Link href="/privacy-policy" className="hover:text-ink">
          Privacy policy
        </Link>
      </footer>
      <HelpChat />
    </div>
  );
}
