'use client';

import { useSyncExternalStore } from 'react';
import { readAnswerFont, readTheme } from '../lib/theme';

const subscribe = (changed: () => void) => {
  window.addEventListener('site-look', changed);
  return () => window.removeEventListener('site-look', changed);
};

/** The choices as they stand, the same in the menu and in Settings. The server cannot know them: it draws the defaults. */
export const useTheme = () => useSyncExternalStore(subscribe, readTheme, () => 'system' as const);
export const useAnswerFont = () => useSyncExternalStore(subscribe, readAnswerFont, () => 'sans' as const);
