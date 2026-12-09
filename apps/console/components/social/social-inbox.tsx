import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import { can } from '@repo/core/permissions';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { listAvailablePages, listConnectedPages, listSocialMessages, SocialError, SOCIAL_INTENTS, type AvailablePage, type SocialIntent, type SocialMessageRow } from '@repo/core/social';
import styles from '@/components/contacts/contacts.module.css';
import { getConsoleDb } from '@/lib/db';
import { connectPageAction, disconnectPageAction, linkSenderAction } from '@/lib/social-actions';
import type { ConsoleSession } from '@/lib/require-console-access';

const INTENT_WORD: Record<SocialIntent, string> = { selling: 'Selling', buying: 'Buying', renting: 'Renting', other: 'Other' };
const OK_WORD: Record<string, string> = {
  connected: 'Page connected. New messages and comments will arrive here.',
  connected_both: 'Page and its Instagram account connected. New messages and comments will arrive here.',
  disconnected: 'Disconnected. Its messages were removed here; Facebook stops sending.',
  linked: 'Tied to the contact. Their messages now show on the contact too.',
  unlinked: 'No longer tied to a contact.',
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * The agency's social inbox (ADR 0115): its own Pages, what people send them with the intent the AI read (a word,
 * never a reply), and tying a sender to a contact by that contact's email. Owners and admins (`social:read`).
 */
export async function SocialInbox({ session, searchParams }: { session: ConsoleSession; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { actor } = session;
  const db = getConsoleDb();
  if (!actor.agencyId || !can(actor, 'social:read', { type: 'social', agencyId: actor.agencyId })) {
    return (
      <div className={styles.wrap}>
        <h1 className={styles.title}>Social inbox</h1>
        <p className={styles.sub}>Only the agency’s owners and admins see its Facebook and Instagram inbox. A sender tied to one of your contacts shows on that contact’s Messages tab.</p>
      </div>
    );
  }
  const mayManage = can(actor, 'social:manage', { type: 'social', agencyId: actor.agencyId });
  const rawIntent = first(sp.intent);
  const intent = (SOCIAL_INTENTS as readonly string[]).includes(rawIntent ?? '') ? (rawIntent as SocialIntent) : null;
  const ok = first(sp.ok);
  const error = first(sp.error);

  const keys = tokenKeysFromEnv();
  let available: AvailablePage[] | null = null;
  let availableError: string | null = null;
  const [connected, messages] = await Promise.all([listConnectedPages(db, actor), listSocialMessages(db, actor, { intent })]);
  if (mayManage && first(sp.add) === '1') {
    try {
      available = keys ? await listAvailablePages(db, actor, { keys }) : [];
    } catch (err) {
      availableError = err instanceof SocialError ? err.message : 'Facebook could not be reached. Try again.';
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>Social inbox</h1>
          <p className={styles.sub}>
            Messages and comments people send the agency’s own Facebook Page and Instagram account. The AI reads each one for selling,
            buying or renting — a label only; nothing is sent back. Reply in Facebook or Instagram.
          </p>
        </div>
      </div>
      {ok && OK_WORD[ok] ? <p role="status" className={styles.sub}>{OK_WORD[ok]}</p> : null}
      {error ? <p role="alert" className={styles.sub} style={{ color: 'var(--rose)' }}>{error}</p> : null}

      <section className={styles.card} aria-labelledby="social-pages">
        <div className={styles.section} style={{ borderTop: 0 }}>
          <h2 id="social-pages" className={styles.sectionTitle}>Connected Pages</h2>
          {connected.length === 0 ? (
            <p className={styles.emptyHint}>
              None yet. {mayManage ? <>First connect the agency’s Facebook account under <Link href="/settings/integrations">Connectors</Link>, then <Link href="/social?add=1">choose its Pages</Link>.</> : 'An owner or admin connects them.'}
            </p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {connected.map((p) => (
                  <tr key={p.id}>
                    <td>{p.platform === 'facebook' ? 'Facebook' : 'Instagram'}</td>
                    <td>{p.name}</td>
                    <td>since <LocalTime iso={p.createdAt.toISOString()} /></td>
                    <td>
                      {mayManage ? (
                        <form action={disconnectPageAction}>
                          <input type="hidden" name="socialPageId" value={p.id} />
                          <button type="submit" className={styles.btn}>Disconnect</button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {mayManage && connected.length > 0 && !available ? <p className={styles.sub}><Link href="/social?add=1">Add another Page</Link></p> : null}
          {availableError ? <p role="alert" className={styles.sub}>{availableError}</p> : null}
          {available ? (
            available.length === 0 ? (
              <p className={styles.emptyHint}>The connected Facebook account manages no Pages.</p>
            ) : (
              <table className={styles.table}>
                <caption className={styles.sub} style={{ textAlign: 'left' }}>Pages the connected Facebook account manages</caption>
                <tbody>
                  {available.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}{p.instagram ? <span className={styles.sub}> · Instagram {p.instagram.username ? `@${p.instagram.username}` : 'linked'}</span> : null}</td>
                      <td>
                        {p.connected ? 'Connected' : p.elsewhere ? 'Connected to another agency' : (
                          <form action={connectPageAction}>
                            <input type="hidden" name="pageId" value={p.id} />
                            <button type="submit" className={styles.btn}>Connect</button>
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
      </section>

      <nav aria-label="Filter by intent" className={styles.sub} style={{ display: 'flex', gap: '0.75rem' }}>
        <Link href="/social" aria-current={!intent ? 'page' : undefined}>All</Link>
        {SOCIAL_INTENTS.map((i) => (
          <Link key={i} href={`/social?intent=${i}`} aria-current={intent === i ? 'page' : undefined}>{INTENT_WORD[i]}</Link>
        ))}
      </nav>

      <section className={styles.card} aria-label="Messages">
        {messages.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No messages{intent ? ` read as ${INTENT_WORD[intent].toLowerCase()}` : ''} yet</p>
            <p className={styles.emptyHint}>They arrive here a few seconds after someone writes to a connected Page.</p>
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr><th>When</th><th>From</th><th>What they wrote</th><th>Read as</th><th>Contact</th></tr>
            </thead>
            <tbody>
              {messages.map((m) => <MessageRow key={m.id} m={m} />)}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function MessageRow({ m }: { m: SocialMessageRow }) {
  return (
    <tr>
      <td data-label="When"><LocalTime iso={m.sentAt.toISOString()} /></td>
      <td data-label="From">
        {m.senderName ?? 'Someone'}
        <div className={styles.sub}>{m.platform === 'facebook' ? 'Facebook' : 'Instagram'} {m.kind === 'dm' ? 'message' : 'comment'} · {m.pageName}</div>
      </td>
      <td data-label="What they wrote" style={{ whiteSpace: 'pre-wrap' }}>{m.text}</td>
      <td data-label="Read as">
        {m.intent ? <span className={styles.chip} title="Read by AI from their words">{INTENT_WORD[m.intent]}</span> : <span className={styles.sub}>{m.intentStatus === 'not_sure' ? 'Not sure' : m.intentStatus ? '—' : 'Reading…'}</span>}
      </td>
      <td data-label="Contact">
        {m.contactId ? (
          <>
            <Link href={`/customers/${m.contactId}?tab=messages`}>{m.contactName ?? 'A contact'}</Link>
            <form action={linkSenderAction}>
              <input type="hidden" name="identityId" value={m.identityId} />
              <input type="hidden" name="email" value="" />
              <button type="submit" className={styles.btn}>Untie</button>
            </form>
          </>
        ) : (
          <form action={linkSenderAction} style={{ display: 'flex', gap: '0.25rem' }}>
            <input type="hidden" name="identityId" value={m.identityId} />
            <input type="email" name="email" required placeholder="Contact’s email" aria-label={`Tie ${m.senderName ?? 'this sender'} to the contact with this email`} />
            <button type="submit" className={styles.btn}>Tie</button>
          </form>
        )}
      </td>
    </tr>
  );
}
