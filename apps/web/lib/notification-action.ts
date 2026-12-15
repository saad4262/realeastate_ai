'use server';

import { markNotificationsSeen } from '@repo/core/notifications';
import { getWebDb } from './db';
import { looksSignedIn, verifiedWebUserForAction } from './session';

/** The bell's "Mark all read". Pressed on `/home` too, outside the middleware, so the session is verified here; the caller's own row, no id in. */
export async function markNotificationsSeenAction(): Promise<boolean> {
  const user = (await looksSignedIn()) ? await verifiedWebUserForAction() : null;
  return user ? markNotificationsSeen(getWebDb(), { userId: user.id }) : false;
}
