'use client';

import { useEffect } from 'react';

export const UNSAVED_MESSAGE = 'You have changes that are not saved. Leave this page and lose them?';

/**
 * Asks before a form with unsaved changes is left: a reload, a closed tab, or a click on any link on the page (a
 * workspace tab, the sidebar, a breadcrumb). The App Router has no "before navigate" event, so the link click is
 * caught in the capture phase, before next/link sees it; declining stops it there, so neither the router nor the
 * browser moves. A link that opens elsewhere (new tab, download, modifier keys) loses nothing and is let through.
 */
export function useUnsavedGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers still want a value here before they show their own prompt.
      e.returnValue = '';
    };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!(a instanceof HTMLAnchorElement)) return;
      if (a.target && a.target !== '_self') return;
      if (a.hasAttribute('download')) return;
      const to = new URL(a.href, window.location.href);
      // Only the #hash changes: the page, and the form on it, stay.
      if (to.origin === window.location.origin && to.pathname === window.location.pathname && to.search === window.location.search) return;
      if (window.confirm(UNSAVED_MESSAGE)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
    };
  }, [active]);
}
