import localFont from 'next/font/local';

/**
 * LIVE HUB's type (ADR 0130): the design's Alata, Instrument Sans, Spline Sans Mono and Newsreader, self-hosted like
 * the console's other fonts (app/fonts; OFL). Loaded only by the hub's layout.
 */
export const alata = localFont({ src: '../../app/fonts/alata-latin-400.woff2', weight: '400', display: 'swap', variable: '--font-alata' });
export const instrument = localFont({ src: '../../app/fonts/instrument-sans-latin-var.woff2', weight: '400 700', display: 'swap', variable: '--font-instrument' });
export const splineMono = localFont({ src: '../../app/fonts/spline-sans-mono-latin-500.woff2', weight: '500', display: 'swap', variable: '--font-spline-mono' });
export const newsreader = localFont({ src: '../../app/fonts/newsreader-latin-var.woff2', weight: '200 800', display: 'swap', variable: '--font-newsreader' });

export const hubFontVars = `${alata.variable} ${instrument.variable} ${splineMono.variable} ${newsreader.variable}`;
