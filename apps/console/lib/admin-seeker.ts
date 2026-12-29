import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getSiteUser, PlatformError, seekerHeader } from '@repo/core/platform';
import { getConsoleDb } from './db';
import { recordPlatformView, requirePlatformAdmin } from './require-platform-admin';

/**
 * One site user's profile tab (ADR 0146): the admin gate, the view recorded before anything is read (as every admin
 * page), and the header every tab draws — asked once per request. A member, an admin or a bad id is a 404.
 */
export const openSeeker = cache(async (userId: string, area: 'user' | 'user_chat' = 'user', refId?: string) => {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, area, refId ?? userId, userId);
  try {
    return { admin, header: await seekerHeader(getConsoleDb(), admin, userId) };
  } catch (err) {
    if (err instanceof PlatformError && err.code === 'not_found') notFound();
    throw err;
  }
});

/** The site-user record the overview, details, preferences, searches and AI tabs share. */
export const loadSiteUser = cache(async (userId: string) => {
  const { admin } = await requirePlatformAdmin();
  return getSiteUser(getConsoleDb(), admin, userId);
});
