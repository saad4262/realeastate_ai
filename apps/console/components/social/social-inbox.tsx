import Link from 'next/link';
import { LocalTime, SubmitButton } from '@repo/ui';
import { can } from '@repo/core/permissions';
import { listSocialMessages, SOCIAL_INTENTS, type SocialIntent, type SocialMessageRow } from '@repo/core/social';
import styles from '@/components/contacts/contacts.module.css';
import { getConsoleDb } from '@/lib/db';
import { linkSenderAction } from '@/lib/social-actions';
import { PagePicker } from './page-picker';
import type { ConsoleSession } from '@/lib/require-console-access';

const INTENT_WORD: Record<SocialIntent, string> = { selling: 'Selling', buying: 'Buying', renting: 'Renting', other: 'Other' };
const OK_WORD: Record<string, string> = {
  connected_facebook: 'Page connected. New messages and comments will arrive here.',
  connected_instagram: 'Instagram account connected. New messages and comments will arrive here.',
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

  const add = first(sp.add);
  const messages = await listSocialMessages(db, actor, { intent });

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>Social inbox</h1>
          <p className={styles.sub}>
            Messages and comments people send the agency’s own Facebook Page and Instagram account. The AI reads each one for selling,
            buying or renting — a label only; the AI sends nothing. Reply from Communication Centre, or in Facebook or Instagram.
          </p>
        </div>
      </div>
      {ok && OK_WORD[ok] ? <p role="status" className={styles.sub}>{OK_WORD[ok]}</p> : null}
      {error ? <p role="alert" className={styles.sub} style={{ color: 'var(--rose)' }}>{error}</p> : null}

      <section className={styles.card} aria-label="Connected Pages">
        {mayManage ? (
          <PagePicker
            actor={actor}
            owner="agency"
            platforms={['facebook', 'instagram']}
            back="/social"
            open={add === '1' || add === 'agency'}
            title="Connected Pages and accounts"
            none={<>None yet. Connect the agency’s Facebook Pages or Instagram under <Link href="/settings/integrations">Connectors</Link>, then choose them here.</>}
          />
        ) : (
          <p className={styles.emptyHint}>An owner or admin chooses the agency’s Pages.</p>
        )}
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
              <SubmitButton className={styles.btn} pending="Untying…">Untie</SubmitButton>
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
