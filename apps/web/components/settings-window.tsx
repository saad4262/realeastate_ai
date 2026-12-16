'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SkillSwitch } from '../app/(workspace)/account/skills/skill-switch';
import { settingsSkillsAction, type SettingsSkills } from '../lib/settings-actions';
import { setAnswerFont, setTheme, type Theme } from '../lib/theme';
import { Glyph, type GlyphName } from './icons';
import styles from './settings-window.module.css';
import type { SidebarAccount } from './sidebar';
import { useAnswerFont, useTheme } from './use-site-look';

const TABS = [
  { id: 'account', group: 'Account', label: 'Account', icon: 'account_circle', words: 'name email password sign out devices delete picture phone download data' },
  { id: 'preferences', group: 'Account', label: 'Preferences', icon: 'tune', words: 'theme dark light system font text size language answer' },
  { id: 'personalisation', group: 'Account', label: 'Personalisation', icon: 'toggle_off', words: 'about you instructions answer length location' },
  { id: 'memory', group: 'Account', label: 'Memory', icon: 'hub', words: 'personal property ai profile learnt past searches history' },
  { id: 'notifications', group: 'Account', label: 'Notifications', icon: 'notifications', words: 'email browser tasks alerts news' },
  { id: 'agents', group: 'Your AI', label: 'Agents', icon: 'smart_toy', words: 'skills switch on off scheduled tasks' },
  { id: 'connectors', group: 'Your AI', label: 'Connectors', icon: 'cable', words: 'google calendar' },
] as const satisfies readonly { id: string; group: string; label: string; icon: GlyphName; words: string }[];
type TabId = (typeof TABS)[number]['id'];

const HASH = '#settings/';
/** Open Settings on a tab. The tab is in the address, so Back closes it and a link can open it. */
export const openSettings = (tab: TabId) => {
  window.location.hash = `settings/${tab}`;
};

const tabInAddress = (): TabId | null => {
  if (!window.location.hash.startsWith(HASH)) return null;
  const id = window.location.hash.slice(HASH.length);
  return TABS.find((t) => t.id === id)?.id ?? 'account';
};

/**
 * All settings (2026-12-16): a window over any page of the workspace. What is drawn and not built yet says "Soon" and
 * cannot be pressed, so nothing looks saved that is not (docs/USERSIDE-UI-PLAN-2.md, step 4).
 */
export function SettingsWindow({ account }: { account: SidebarAccount | null }) {
  const box = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<TabId | null>(null);
  const [find, setFind] = useState('');
  const [skills, setSkills] = useState<SettingsSkills | null>(null);

  useEffect(() => {
    const read = () => setTab(tabInAddress());
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'Comma') {
        e.preventDefault();
        openSettings('account');
      }
    };
    read();
    window.addEventListener('hashchange', read);
    window.addEventListener('popstate', read);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('hashchange', read);
      window.removeEventListener('popstate', read);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (tab && !box.current?.open) box.current?.showModal();
    if (!tab && box.current?.open) box.current.close();
  }, [tab]);

  const needsSkills = Boolean(account) && (tab === 'agents' || tab === 'memory');
  const loadSkills = useCallback(() => void settingsSkillsAction().then(setSkills).catch(() => {}), []);
  useEffect(() => {
    if (needsSkills) loadSkills();
  }, [needsSkills, loadSkills]);

  const close = () => {
    if (window.location.hash.startsWith(HASH)) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    setTab(null);
    setFind('');
  };

  const word = find.trim().toLowerCase();
  const shown = useMemo(() => TABS.filter((t) => !word || `${t.label} ${t.words}`.toLowerCase().includes(word)), [word]);
  const now = TABS.find((t) => t.id === tab);

  return (
    <dialog ref={box} className={styles.window} aria-labelledby="settings-title" onClose={() => tab && close()}>
      {now ? (
        <div className={styles.split}>
          <nav className={styles.side} aria-label="Settings">
            <label className={styles.search}>
              <Glyph name="search" className="size-4" />
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search settings" aria-label="Search settings" />
            </label>
            {[...new Set(shown.map((t) => t.group))].map((group) => (
              <div key={group} className={styles.group}>
                <p className={styles.groupName}>{group}</p>
                {shown
                  .filter((t) => t.group === group)
                  .map((t) => (
                    <button key={t.id} type="button" className={styles.tab} aria-current={t.id === tab ? 'page' : undefined} onClick={() => openSettings(t.id)}>
                      <Glyph name={t.icon} className="size-[17px]" />
                      {t.label}
                    </button>
                  ))}
              </div>
            ))}
            {shown.length ? null : <p className={styles.note}>No setting matches “{find.trim()}”.</p>}
          </nav>

          <div className={styles.page}>
            <header className={styles.head}>
              <h2 id="settings-title">{now.label}</h2>
              <button type="button" className={styles.close} onClick={close} aria-label="Close settings">
                <Glyph name="close" className="size-[18px]" />
              </button>
            </header>
            {tab === 'account' ? <Account account={account} /> : null}
            {tab === 'preferences' ? <Preferences /> : null}
            {tab === 'personalisation' ? <Personalisation /> : null}
            {tab === 'memory' ? <Memory skills={skills} signedIn={Boolean(account)} onChanged={loadSkills} onLeave={close} /> : null}
            {tab === 'notifications' ? <Notifications /> : null}
            {tab === 'agents' ? <Agents skills={skills} signedIn={Boolean(account)} onChanged={loadSkills} /> : null}
            {tab === 'connectors' ? (
              <Card>
                <Row title="Google Calendar" text="Put your open homes in your calendar." soon>
                  <Toggle label="Google Calendar" />
                </Row>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

const Card = ({ children }: { children: ReactNode }) => <div className={styles.card}>{children}</div>;
const Title = ({ children }: { children: ReactNode }) => <h3 className={styles.section}>{children}</h3>;

function Row({ title, text, soon = false, children }: { title: string; text?: string; soon?: boolean; children?: ReactNode }) {
  return (
    <div className={styles.row}>
      <div className={styles.rowText}>
        <p className={styles.rowTitle}>
          {title}
          {soon ? <span className={styles.soon}>Soon</span> : null}
        </p>
        {text ? <p className={styles.note}>{text}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Drawn, not built: they say so and cannot be used. */
const Toggle = ({ label }: { label: string }) => <button type="button" role="switch" aria-checked={false} aria-label={label} disabled className={styles.toggle} />;
const Pick = ({ label, value }: { label: string; value: string }) => (
  <select disabled aria-label={label} className={styles.pick}>
    <option>{value}</option>
  </select>
);

const SignInFirst = () => (
  <p className={styles.note}>
    <Link href={`/login?next=${encodeURIComponent('/')}`} className={styles.link}>
      Sign in
    </Link>{' '}
    to see this.
  </p>
);

function Account({ account }: { account: SidebarAccount | null }) {
  if (!account) return <SignInFirst />;
  return (
    <>
      <Title>Details</Title>
      <Card>
        <Row title="Profile picture" soon>
          <span className={styles.avatar} aria-hidden>
            {(account.name.trim()[0] ?? '?').toUpperCase()}
          </span>
        </Row>
        <Row title="Full name">
          <span className={styles.value}>{account.name}</span>
        </Row>
        <Row title="Email">
          <span className={styles.value}>{account.email}</span>
        </Row>
        <Row title="Phone number" soon>
          <button type="button" className={styles.button} disabled>
            Add phone
          </button>
        </Row>
      </Card>
      <Title>Security</Title>
      <Card>
        <Row title="Password" text="We email you a link to choose a new one.">
          <Link href="/reset" className={styles.button}>
            Change password
          </Link>
        </Row>
        <Row title="This device">
          <form method="post" action="/sign-out">
            <button type="submit" className={styles.button}>
              Sign out
            </button>
          </form>
        </Row>
        <Row title="All devices" text="Every browser and phone you are signed in on, this one included.">
          <form method="post" action="/sign-out">
            <input type="hidden" name="scope" value="global" />
            <button type="submit" className={styles.button}>
              Sign out everywhere
            </button>
          </form>
        </Row>
      </Card>
      <Title>Your data</Title>
      <Card>
        <Row title="Download my data" text="A copy of what we keep about you." soon>
          <button type="button" className={styles.button} disabled>
            Download
          </button>
        </Row>
        <Row title="Delete account" text="Your account and everything in it, for good.">
          <Link href="/account/delete" className={`${styles.button} ${styles.danger}`}>
            Delete account
          </Link>
        </Row>
      </Card>
    </>
  );
}

const LOOKS: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

function Preferences() {
  const theme = useTheme();
  const font = useAnswerFont();
  return (
    <>
      <Title>Appearance</Title>
      <Card>
        <div className={styles.block}>
          <p className={styles.rowTitle}>Theme</p>
          <p className={styles.note}>How this site looks on this device. System follows your device.</p>
          <div className={styles.choices}>
            {LOOKS.map((l) => (
              <button key={l.id} type="button" className={styles.choice} aria-pressed={theme === l.id} onClick={() => setTheme(l.id)}>
                <span className={styles.sample} data-look={l.id} aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
                <span className={styles.choiceName}>
                  {theme === l.id ? <Glyph name="check" className="size-4" /> : null}
                  {l.label}
                </span>
              </button>
            ))}
          </div>
        </div>
        <Row title="Answer font" text="The letters the guide and the agents answer in.">
          <div className={styles.choices}>
            {(['serif', 'sans'] as const).map((f) => (
              <button key={f} type="button" className={styles.choice} aria-pressed={font === f} onClick={() => setAnswerFont(f)}>
                <span className={styles.letters} data-font={f} aria-hidden>
                  Aa
                </span>
                <span className={styles.choiceName}>
                  {font === f ? <Glyph name="check" className="size-4" /> : null}
                  {f === 'serif' ? 'Serif' : 'Sans-serif'}
                </span>
              </button>
            ))}
          </div>
        </Row>
        <Row title="Text size" soon>
          <Pick label="Text size" value="Default" />
        </Row>
      </Card>
      <Title>Language</Title>
      <Card>
        <Row title="Site language" text="The language this site is shown in." soon>
          <Pick label="Site language" value="English" />
        </Row>
        <Row title="Answer language" text="The language the guide answers in." soon>
          <Pick label="Answer language" value="Same as my message" />
        </Row>
      </Card>
    </>
  );
}

function Personalisation() {
  return (
    <>
      <Title>About you</Title>
      <Card>
        <div className={styles.block}>
          <p className={styles.rowTitle}>
            What should the guide know about you?
            <span className={styles.soon}>Soon</span>
          </p>
          <textarea disabled rows={3} className={styles.area} placeholder="First home buyer, two children, we work from home…" aria-label="What the guide should know about you" />
        </div>
      </Card>
      <Title>Answers</Title>
      <Card>
        <Row title="Answer length" soon>
          <Pick label="Answer length" value="Default" />
        </Row>
        <Row title="Use my location" text="To search near you without typing a suburb." soon>
          <Toggle label="Use my location" />
        </Row>
      </Card>
    </>
  );
}

function Memory({ skills, signedIn, onChanged, onLeave }: { skills: SettingsSkills | null; signedIn: boolean; onChanged: () => void; onLeave: () => void }) {
  const own = skills?.find((s) => s.key === 'personal_profile');
  return (
    <Card>
      <Row title="Personal Property AI" text="Learns what you like from your searches and saved homes, so answers fit you.">
        {own ? <SkillSwitch key={String(own.on)} skillKey={own.key} name={own.name} on={own.on} onChanged={onChanged} /> : signedIn ? <span className={styles.note}>Loading…</span> : null}
      </Row>
      <Row title="What it has learnt" text="See it, change it or delete it.">
        <Link href={signedIn ? '/account/profile' : '/login?next=/account/profile'} className={styles.button} onClick={onLeave}>
          {signedIn ? 'Open' : 'Sign in'}
        </Link>
      </Row>
      <Row title="Use past searches" text="Let the guide look back at earlier chats to answer." soon>
        <Toggle label="Use past searches" />
      </Row>
    </Card>
  );
}

function Notifications() {
  return (
    <Card>
      {[
        ['Browser notifications', 'A message on this device when a task finishes.'],
        ['Scheduled tasks', 'When a task has run and found something.'],
        ['Alerts', 'New homes for your searches, and changes to homes you follow.'],
        ['Messages', 'When an agency replies to you.'],
        ['News', 'New features and tips, now and then.'],
      ].map(([title, text], i) => (
        <Row key={title} title={title!} text={text} soon>
          {i === 0 ? (
            <button type="button" className={styles.button} disabled>
              Turn on
            </button>
          ) : (
            <Pick label={title!} value="Email" />
          )}
        </Row>
      ))}
    </Card>
  );
}

function Agents({ skills, signedIn, onChanged }: { skills: SettingsSkills | null; signedIn: boolean; onChanged: () => void }) {
  if (!signedIn) return <SignInFirst />;
  if (!skills) return <p className={styles.note}>Loading your agents…</p>;
  return (
    <Card>
      {skills.map((s) => (
        <Row key={s.key} title={s.name} text={s.description}>
          <SkillSwitch key={String(s.on)} skillKey={s.key} name={s.name} on={s.on} onChanged={onChanged} />
        </Row>
      ))}
    </Card>
  );
}
