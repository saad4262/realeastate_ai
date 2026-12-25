import type { Metadata } from 'next';
import localFont from 'next/font/local';
import '@repo/ui/styles.css';
// After the shared tokens, so `@theme` can build on them and a utility class
// always wins over a base rule rather than depending on file order.
import './tailwind.css';
import { THEME_SCRIPT } from '../lib/theme';
import { FONT_SET, siteFonts } from './site-fonts';
import { SignInDialog } from '../components/sign-in-dialog';

/**
 * Self-hosted, so the critical path holds no third-party round trip.
 *
 * These were two render-blocking <link>s to fonts.googleapis.com: a DNS lookup,
 * a TLS handshake and a CSS round trip to another origin before the page could
 * paint any text — on the consumer site, where that is the first impression and
 * the Core Web Vitals. next/font/local serves them from this origin and emits
 * the @font-face itself. The files are in ./fonts (Google's latin variable cuts,
 * OFL): next/font/google fetched them at build time, and a slow answer from
 * Google failed the Vercel build. The size-adjusted fallback it
 * generates is what stops the headline moving when the real face lands.
 *
 * The portal skin is site-wide (2026-11-10), so its two families (Inter and
 * Plus Jakarta Sans, portal-fonts.ts) are on <html> for every page. Fraunces
 * went: nothing draws in it any more. Source Sans stays because the skin's
 * font stacks name it as the fallback, and an undefined var() in a stack
 * would void the whole declaration.
 */
const sourceSans = localFont({
  src: './fonts/source-sans-3-latin-var.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-source-sans',
});

export const metadata: Metadata = {
  title: 'Property Platform — AI property search',
  description:
    'Search live Australian listings with filters, or ask the AI property guide in plain English.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script sets data-theme before React arrives, so this element's attributes may differ from the server's.
    <html lang="en-AU" data-fonts={FONT_SET} className={`${siteFonts} ${sourceSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      {/*
        Extensions (password managers, ColorZilla, Grammarly) write attributes
        onto <body> before React hydrates, which reads as a server/client
        mismatch that no code change can prevent. This silences the attribute
        diff on this one element only — children are still checked normally, so
        a real mismatch inside the app still surfaces.
      */}
      <body suppressHydrationWarning>
        {children}
        <SignInDialog />
      </body>
    </html>
  );
}
