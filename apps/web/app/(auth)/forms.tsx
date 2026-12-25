'use client';

import { useActionState, type ReactNode } from 'react';
import { requestResetAction, setPasswordAction, signInAction, signUpAction, type AuthState } from './actions';
import { MIN_PASSWORD } from './constants';
import { FORGOT_ERRORS, LOGIN_ERRORS, RESET_ERRORS, SIGNUP_ERRORS, errorText } from './messages';
import { SubmitButton } from './submit-button';
import styles from './auth.module.css';

/**
 * Everything the sign-in popup (components/sign-in-dialog.tsx) shows: sign in, sign up, forgot password and set a
 * new password, each with its own error and "check your email" step. Since 2026-12-25 this is the only place they
 * are drawn; the old pages only open the popup. An action's error comes back as state and is shown here; success
 * redirects (that carries the session cookie).
 */
export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

type Go = (mode: AuthMode) => void;

/** The id the popup's aria-labelledby names. */
export const AUTH_TITLE_ID = 'sign-in-dialog-title';

export function AuthPanel({ mode, next, error, go }: { mode: AuthMode; next: string; error?: string; go: Go }) {
  // Keyed by mode: switching view starts that form clean.
  if (mode === 'signup') return <SignupForm key="signup" next={next} go={go} />;
  if (mode === 'forgot') return <ForgotForm key="forgot" go={go} />;
  if (mode === 'reset') return <ResetForm key="reset" error={error} go={go} />;
  return <LoginForm key="login" next={next} error={error} go={go} />;
}

function Head({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h2 id={AUTH_TITLE_ID} className={styles.title}>
        {title}
      </h2>
      <p className={styles.subtitle}>{children}</p>
    </>
  );
}

function Alert({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className={styles.alert}>
      <span aria-hidden>!</span>
      <span>{text}</span>
    </p>
  ) : null;
}

function Sent({ title, children, go }: { title: string; children: ReactNode; go: Go }) {
  return (
    <>
      <div className={styles.sentIcon} aria-hidden>
        ✉︎
      </div>
      <h2 id={AUTH_TITLE_ID} className={styles.title}>
        {title}
      </h2>
      {children}
      <p className={styles.below}>
        <button type="button" className={styles.link} onClick={() => go('login')}>
          Back to sign in
        </button>
      </p>
    </>
  );
}

function Email({ autoFocus, value }: { autoFocus?: boolean; value?: string }) {
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor="email">
        Email address
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        autoFocus={autoFocus}
        defaultValue={value ?? ''}
        placeholder="you@example.com"
        className={styles.input}
      />
    </div>
  );
}

function NewPassword({ label, autoFocus }: { label: string; autoFocus?: boolean }) {
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor="password">
        {label}
      </label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD}
        autoFocus={autoFocus}
        placeholder="••••••••"
        className={styles.input}
      />
      {/* Said before it is broken, not as an error afterwards. */}
      <span className={styles.hint}>At least {MIN_PASSWORD} characters.</span>
    </div>
  );
}

function LoginForm({ next, error, go }: { next: string; error?: string; go: Go }) {
  const [state, action] = useActionState<AuthState, FormData>(signInAction, error ? { error } : null);
  return (
    <>
      <Head eyebrow="Welcome back" title="Sign in">
        Chat with the property guide, save homes and get alerts. You come straight back here.
      </Head>
      <Alert text={errorText(LOGIN_ERRORS, state?.error)} />
      <form action={action} className={styles.form}>
        <input type="hidden" name="next" value={next} />
        <Email autoFocus value={state?.email} />
        <div className={styles.field}>
          <label className={styles.label} htmlFor="password">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="••••••••"
            className={styles.input}
          />
        </div>
        <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
      </form>
      <div className={styles.meta}>
        <div className={styles.metaRow}>
          <span>
            New here?{' '}
            <button type="button" className={styles.link} onClick={() => go('signup')}>
              Create an account
            </button>
          </span>
          <button type="button" className={styles.link} onClick={() => go('forgot')}>
            Forgot password?
          </button>
        </div>
      </div>
    </>
  );
}

function SignupForm({ next, go }: { next: string; go: Go }) {
  const [state, action] = useActionState<AuthState, FormData>(signUpAction, null);
  /**
   * Only reached when the Supabase project has "Confirm email" on: signUp returns no session and the account is not
   * usable yet. Branches on what actually came back rather than assuming a setting.
   */
  if (state?.sent) {
    return (
      <Sent title="Confirm your email" go={go}>
        <p className={styles.subtitle}>
          We have sent you a link. Open it and your account is ready — you will not need to do this again.
        </p>
        <p className={styles.notice}>
          <span aria-hidden>·</span>
          <span>It can take a minute, and it sometimes lands in spam.</span>
        </p>
      </Sent>
    );
  }
  return (
    <>
      <Head eyebrow="Free · takes a minute" title="Create your free account">
        Chat with the property guide, save homes and get alerts. You come straight back here.
      </Head>
      <Alert text={errorText(SIGNUP_ERRORS, state?.error)} />
      <form action={action} className={styles.form}>
        <input type="hidden" name="next" value={next} />
        <div className={styles.field}>
          <label className={styles.label} htmlFor="name">
            Your name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            required
            maxLength={120}
            autoFocus
            defaultValue={state?.name ?? ''}
            placeholder="Alex Taylor"
            className={styles.input}
          />
        </div>
        <Email value={state?.email} />
        <NewPassword label="Password" />
        <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
      </form>
      <p className={styles.fine}>
        We use your address to sign you in and to send the alerts you ask for, and for nothing else. Every alert email
        has a one-click unsubscribe, and you can delete your saved searches and conversations at any time.
      </p>
      <div className={styles.meta}>
        Already have an account?{' '}
        <button type="button" className={styles.link} onClick={() => go('login')}>
          Sign in
        </button>
      </div>
    </>
  );
}

function ForgotForm({ go }: { go: Go }) {
  const [state, action] = useActionState<AuthState, FormData>(requestResetAction, null);
  /**
   * Shown whether or not the address has an account: "no account with that email" on a public form is an
   * enumeration oracle. Somebody who mistyped finds out the way they would anywhere else: nothing arrives.
   */
  if (state?.sent) {
    return (
      <Sent title="Check your email" go={go}>
        <p className={styles.subtitle}>If there is an account with that address, a link to set a new password is on its way.</p>
      </Sent>
    );
  }
  return (
    <>
      <Head eyebrow="Password" title="Reset your password">
        Give us the address on your account and we will email you a link to set a new one.
      </Head>
      <Alert text={errorText(FORGOT_ERRORS, state?.error)} />
      <form action={action} className={styles.form}>
        <Email autoFocus value={state?.email} />
        <SubmitButton pendingLabel="Sending the link…">Email me a reset link</SubmitButton>
      </form>
      <div className={styles.meta}>
        <button type="button" className={styles.link} onClick={() => go('login')}>
          Back to sign in
        </button>
      </div>
    </>
  );
}

/** Reached from the emailed link: the callback has traded it for a session, which is the whole authorisation. */
function ResetForm({ error, go }: { error?: string; go: Go }) {
  const [state, action] = useActionState<AuthState, FormData>(setPasswordAction, error ? { error } : null);
  return (
    <>
      <Head eyebrow="Password" title="Set a new password">
        Choose something you have not used elsewhere.
      </Head>
      <Alert text={errorText(RESET_ERRORS, state?.error)} />
      <form action={action} className={styles.form}>
        <NewPassword label="New password" autoFocus />
        <SubmitButton pendingLabel="Saving…">Save new password</SubmitButton>
      </form>
      <div className={styles.meta}>
        <button type="button" className={styles.link} onClick={() => go('forgot')}>
          Send me another link
        </button>
      </div>
    </>
  );
}
