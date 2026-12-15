import localFont from 'next/font/local';
import { portalFonts } from './portal-fonts';

/**
 * The typeface switch (2026-12-14). 'reference': the guide redesign's set — Instrument Sans for text, Newsreader for
 * the name in the sidebar, Alata for greetings and headings. 'portal': Inter and Plus Jakarta Sans, as before.
 * To go back, change this one word: nothing else names a family (tailwind.css reads `data-fonts` off <html>).
 */
export const FONT_SET: 'reference' | 'portal' = 'reference';

// Local files (./fonts), as portal-fonts.ts explains: the build fetches nothing from Google.
const instrument = localFont({
  src: './fonts/instrument-sans-latin-var.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-instrument',
});

// Only the sidebar's name and a few headings are set in these two, so they do not hold up the first paint.
const newsreader = localFont({
  src: './fonts/newsreader-latin-var.woff2',
  weight: '400 700',
  display: 'swap',
  preload: false,
  variable: '--font-newsreader',
});

const alata = localFont({
  src: './fonts/alata-latin-400.woff2',
  weight: '400',
  display: 'swap',
  preload: false,
  variable: '--font-alata',
});

/** The classes for <html>: the portal pair always (pages still name it), the reference three when they are on. */
export const siteFonts = FONT_SET === 'reference' ? `${portalFonts} ${instrument.variable} ${newsreader.variable} ${alata.variable}` : portalFonts;
