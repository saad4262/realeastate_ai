/**
 * How the site looks on this browser (2026-12-16): the theme and the answers' font. Two first-party cookies, kept a
 * year and read only by the script below, so no page has to read a session or a cookie and `/home` stays static.
 * System stores nothing: the device decides, and the site follows when it changes.
 */
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_TEXT: Record<Theme, string> = { light: 'Light', dark: 'Dark', system: 'System' };
export type AnswerFont = 'serif' | 'sans';

/** Runs in <head> before anything is drawn, so a dark page never flashes white. Plain ES5, no imports. */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,m=window.matchMedia('(prefers-color-scheme: dark)');function a(){var t=document.cookie.match(/(?:^|; )theme=(light|dark)/),f=document.cookie.match(/(?:^|; )answer_font=serif/);d.setAttribute('data-theme',t?t[1]:m.matches?'dark':'light');if(f)d.setAttribute('data-answer-font','serif');else d.removeAttribute('data-answer-font')}a();m.addEventListener('change',a);window.addEventListener('site-look',a)})()`;

const YEAR = 60 * 60 * 24 * 365;
function keep(name: string, value: string | null) {
  document.cookie = `${name}=${value ?? ''}; path=/; samesite=lax; max-age=${value === null ? 0 : YEAR}${window.location.protocol === 'https:' ? '; secure' : ''}`;
  window.dispatchEvent(new Event('site-look'));
}

export const readTheme = (): Theme => (document.cookie.match(/(?:^|; )theme=(light|dark)/)?.[1] as Theme | undefined) ?? 'system';
export const setTheme = (theme: Theme) => keep('theme', theme === 'system' ? null : theme);
export const readAnswerFont = (): AnswerFont => (/(?:^|; )answer_font=serif/.test(document.cookie) ? 'serif' : 'sans');
export const setAnswerFont = (font: AnswerFont) => keep('answer_font', font === 'serif' ? 'serif' : null);
