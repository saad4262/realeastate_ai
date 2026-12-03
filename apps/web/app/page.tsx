/**
 * The plain address opens the property guide (ADR 0110). The portal home — search hero, explore tiles,
 * latest listings — is `/home`. `/chat` stays the guide's own address: its threads and links all use it.
 */
export { default, metadata } from './chat/page';

// Segment config must be written here, not re-exported: Next reads it statically.
export const dynamic = 'force-dynamic';
