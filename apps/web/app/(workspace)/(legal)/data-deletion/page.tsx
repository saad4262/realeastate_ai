import type { Metadata } from 'next';
import { WebShell } from '../../../../components/web-shell';
import { LEGAL } from '../legal';
import styles from '../legal.module.css';

export const metadata: Metadata = {
  title: `Data deletion — ${LEGAL.siteName}`,
  description: `How to delete the data ${LEGAL.siteName} holds about you, including connected Facebook, Instagram, LinkedIn and TikTok accounts.`,
};

/**
 * Data deletion instructions (ADR 0117 §7): the page Meta, LinkedIn and TikTok's reviews ask for, and where Meta's
 * deletion callback sends a person with their confirmation code. It must stay true to the code: the callback deletes
 * the Facebook connection and the Page access it gave as soon as Meta asks.
 */
export default async function DataDeletionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).code;
  const code = typeof raw === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(raw) ? raw : null;
  return (
    <WebShell bare>
      <article className={styles.page}>
        <h1 className={styles.title}>Deleting your data</h1>
        {code ? (
          <p role="status">
            <strong>Your request was received and carried out.</strong> Confirmation code: <code>{code}</code>. We deleted
            the Facebook connection your account made and cleared the Page access it gave as soon as Facebook told us you
            removed our app.
          </p>
        ) : null}

        <h2>Social media accounts you connected</h2>
        <ul>
          <li><strong>Disconnect it here</strong>: in the console, open Connectors and press Disconnect (a single Page: Social posts, or Social inbox for an agency’s Pages). We delete the stored access tokens at once.</li>
          <li><strong>Facebook</strong>: you can also remove our app in Facebook → Settings &amp; privacy → Settings → Apps and websites. Facebook tells us, and we delete that connection and the Page access it gave straight away.</li>
          <li><strong>Instagram</strong>: you can also remove our app in Instagram → Settings → Website permissions → Apps and websites. Instagram tells us, and we delete that connection straight away.</li>
          <li><strong>LinkedIn</strong>: remove our app in LinkedIn → Settings → Data privacy → Permitted services, then disconnect it here so our copy of the token is deleted too.</li>
          <li><strong>TikTok</strong>: disconnecting here also tells TikTok to revoke our access. You can also remove it in TikTok → Settings and privacy → Security → Manage app permissions.</li>
        </ul>
        <p>Posts already published stay on Facebook, Instagram, LinkedIn or TikTok until you delete them there. Deleting a post in our software removes our copy and its uploaded photos and videos.</p>

        <h2>Everything else</h2>
        <p>
          You can delete your own account from your account page, or email us at {LEGAL.privacyEmail} and we will delete
          the personal information we hold about you within 30 days, except what the law requires us to keep. Records an
          agency keeps about its clients belong to that agency: ask the agency, or ask us and we will pass your request on.
        </p>
        <p>More detail is in our <a href="/privacy-policy">privacy policy</a>.</p>
      </article>
    </WebShell>
  );
}
