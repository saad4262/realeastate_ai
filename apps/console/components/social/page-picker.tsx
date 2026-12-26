import Link from 'next/link';
import { LocalTime, SubmitButton } from '@repo/ui';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { listAvailablePages, listConnectedPages, SocialError, type AvailablePage, type PageOwner, type PagePlatform } from '@repo/core/social';
import type { Actor } from '@repo/core/permissions';
import styles from '@/components/contacts/contacts.module.css';
import { getConsoleDb } from '@/lib/db';
import { connectPageAction, disconnectPageAction } from '@/lib/social-actions';

const WORD: Record<PagePlatform, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn' };

/**
 * ADR 0118: the Pages one owner has chosen — the agency's or the person's own — and, when opened (`?add=<owner>`),
 * the ones their connections manage, to choose from. Listing what a connection manages calls the platform, so it
 * only happens when asked. can() decides in core; this only shows what it is given.
 */
export async function PagePicker({
  actor,
  owner,
  platforms,
  back,
  open,
  title,
  none,
}: {
  actor: Actor;
  owner: PageOwner;
  platforms: readonly PagePlatform[];
  back: '/social' | '/social-posts' | '/my-social-posts';
  open: boolean;
  title: string;
  none: React.ReactNode;
}) {
  const db = getConsoleDb();
  const connected = (await listConnectedPages(db, actor, owner)).filter((p) => platforms.includes(p.platform));
  let available: AvailablePage[] | null = null;
  let problems: string[] = [];
  if (open) {
    const keys = tokenKeysFromEnv();
    try {
      const r = keys ? await listAvailablePages(db, actor, { keys }, owner) : { pages: [], problems: ['Connectors are not set up on this server.'] };
      available = r.pages.filter((p) => platforms.includes(p.platform));
      problems = r.problems;
    } catch (err) {
      problems = [err instanceof SocialError ? err.message : 'The platforms could not be reached. Try again.'];
    }
  }
  const id = `pages-${owner}-${back.slice(1)}`;

  return (
    <div className={styles.section} style={{ borderTop: 0 }}>
      <h2 id={id} className={styles.sectionTitle}>{title}</h2>
      {connected.length === 0 ? (
        <p className={styles.emptyHint}>{none}</p>
      ) : (
        <table className={styles.table} aria-labelledby={id}>
          <tbody>
            {connected.map((p) => (
              <tr key={p.id}>
                <td>{WORD[p.platform]}</td>
                <td>{p.name}</td>
                <td>since <LocalTime iso={p.createdAt.toISOString()} /></td>
                <td>
                  <form action={disconnectPageAction}>
                    <input type="hidden" name="socialPageId" value={p.id} />
                    <input type="hidden" name="back" value={back} />
                    <SubmitButton className={styles.btn} pending="Disconnecting…">Disconnect</SubmitButton>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!open ? <p className={styles.sub}><Link href={`${back}?add=${owner}`}>{connected.length ? 'Add another' : 'Choose'}</Link></p> : null}
      {problems.map((m) => <p key={m} role="alert" className={styles.sub}>{m}</p>)}
      {available ? (
        available.length === 0 ? (
          <p className={styles.emptyHint}>Nothing to choose from the connected accounts.</p>
        ) : (
          <table className={styles.table}>
            <caption className={styles.sub} style={{ textAlign: 'left' }}>What your connected accounts manage</caption>
            <tbody>
              {available.map((p) => (
                <tr key={p.ref}>
                  <td>{WORD[p.platform]}</td>
                  <td>{p.name}</td>
                  <td>
                    {p.connected ? 'Connected' : p.elsewhere ? 'Connected to another agency' : (
                      <form action={connectPageAction}>
                        <input type="hidden" name="ref" value={p.ref} />
                        <input type="hidden" name="owner" value={owner} />
                        <input type="hidden" name="back" value={back} />
                        <SubmitButton className={styles.btn} pending="Connecting…">Connect</SubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}
    </div>
  );
}
