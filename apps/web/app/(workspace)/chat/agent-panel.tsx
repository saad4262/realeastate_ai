'use client';

import Link from 'next/link';
import { agentGlyph, agentIcon } from '../../../components/agent-icons';
import { Glyph, Icon } from '../../../components/icons';
import { InfoPanel } from '../../../components/info-panel';
import styles from '../../../components/sidebar.module.css';
import { SkillSwitch } from '../account/skills/skill-switch';

/** The agent a chat was opened with (`/chat?agent=…`), resolved on the server (page.tsx). */
export type ChatAgent = {
  key: string;
  name: string;
  description: string;
  group: string;
  kind: 'answers' | 'acts';
  /** Running for this person right now. */
  on: boolean;
  /** The buyer's own switch; null signed out, when there is no switch to show. */
  chosen: boolean | null;
  /** Works only signed in. */
  account: boolean;
};

/**
 * Its chats, until a thread records which agent it was opened with: they all start "Ask {name}:" (ChatView.send).
 * shortcut: a renamed or re-worded first message drops out, upgrade to a chat_thread.agent_key column.
 */
const isAgentThread = (title: string, name: string) => title.toLowerCase().startsWith(`ask ${name.toLowerCase()}`);

/** The reference's Library headings, from the day groups the page already worked out on the server (page.tsx). */
const LIBRARY_GROUPS = ['Today', 'This week', 'Older'] as const;
const libraryGroup = (group: string) => (group === 'Today' ? 'Today' : group === 'Yesterday' || group === 'Previous 7 days' ? 'This week' : 'Older');

export function AgentPanel({
  agent,
  threads,
  docked,
  open,
  onClose,
}: {
  agent: ChatAgent;
  threads: { id: string; title: string; group: string }[];
  docked: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const glyph = agentGlyph(agent.key);
  const library = threads.filter((t) => isAgentThread(t.title, agent.name));

  return (
    <InfoPanel
      title={agent.name}
      icon={glyph ? <Glyph name={glyph} className="size-[18px]" /> : <Icon name={agentIcon(agent.key)} className="size-[18px]" />}
      docked={docked}
      open={open}
      onClose={onClose}
      initialTab="details"
      tabs={[
        {
          id: 'activity',
          label: 'Activity',
          content: (
            <p className={styles.infoNote}>
              Nothing has run on its own yet. When a scheduled task uses {agent.name}, each run will show here.
            </p>
          ),
        },
        {
          id: 'library',
          label: 'Library',
          content: library.length ? (
            LIBRARY_GROUPS.map((heading) => {
              const rows = library.filter((t) => libraryGroup(t.group) === heading);
              return rows.length ? (
                <section key={heading} className={styles.infoGroup}>
                  <h3 className={styles.infoGroupTitle}>{heading}</h3>
                  <ul className={styles.infoCard}>
                    {rows.map((t) => (
                      <li key={t.id}>
                        <Link href={`/chat?thread=${t.id}`} onClick={onClose} title={t.title}>
                          <Glyph name="chat_bubble" className="size-[17px]" />
                          <span>{t.title.replace(/^ask [^:]+:\s*/i, '')}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null;
            })
          ) : (
            <p className={styles.infoNote}>No chats with {agent.name} yet. Ask it something and the chat is kept here.</p>
          ),
        },
        {
          id: 'details',
          label: 'Details',
          content: (
            <div className={styles.infoCard}>
              <p className={styles.infoLabel} style={{ marginTop: '0.25rem' }}>What it does</p>
              <p className="m-0">{agent.description}</p>

              <div className={styles.infoRow}>
                <div>
                  <p className={styles.infoLabel}>{agent.group}</p>
                  <p className="m-0">{agent.kind === 'acts' ? 'Acts for you' : 'Answers your questions'}</p>
                </div>
                {agent.chosen === null ? null : <SkillSwitch skillKey={agent.key} name={agent.name} on={agent.chosen} />}
              </div>

              <p className={styles.infoNote} style={{ marginTop: '1rem' }}>
                {agent.chosen === null
                  ? agent.account
                    ? `${agent.name} needs an account. `
                    : 'Sign in to switch it on or off. '
                  : agent.on
                    ? 'Everything you ask here goes to the property guide, which hands it to this agent. '
                    : "It is off, so the guide will say it can't help with this until you switch it on. "}
                {agent.chosen === null ? (
                  <Link href={`/login?next=${encodeURIComponent(`/chat?agent=${agent.key}`)}`} className={styles.infoLink}>
                    Sign in
                  </Link>
                ) : (
                  <Link href="/account/skills" className={styles.infoLink}>
                    All agents
                  </Link>
                )}
              </p>
            </div>
          ),
        },
      ]}
    />
  );
}
