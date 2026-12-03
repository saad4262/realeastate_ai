import { redirect } from 'next/navigation';

/**
 * My alerts is part of Automations now (ADR 0110): one place for everything a person has set up. The address stays
 * because every alert email, the unsubscribe page and old bookmarks link here. Middleware still sends a signed-out
 * visitor to /login first.
 */
// Dynamic on purpose: a statically prerendered redirect broke sign-in's server-action redirect here ("An unexpected response was received from the server").
export const dynamic = 'force-dynamic';

export default function AlertsPage(): never {
  redirect('/account/automations');
}
