import type { IconName } from '../icons';

/** A collection's icon word (core carries only the word) to this site's line icon. An unknown word gets the document. */
const KNOWN = new Set<string>(['sparkle', 'user', 'search', 'bot', 'heart', 'calendar', 'mail', 'chart', 'edit', 'doc']);
export const helpIcon = (word: string): IconName => (KNOWN.has(word) ? (word as IconName) : 'doc');
