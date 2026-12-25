import Link from 'next/link';
import { signInAction, signUpAction } from './actions';
import { MIN_PASSWORD } from './constants';
import { SubmitButton } from './submit-button';
import styles from './auth.module.css';

/**
 * The sign-in and sign-up forms, shared by their pages and the sign-in popup (components/sign-in-dialog.tsx).
 * Errors come back as a redirect to the page (`?error=`), so the page says them, popup or not.
 */
export function LoginForm({ next, email }: { next: string; email?: string }) {
  return (
    <>
      <form action={signInAction} className={styles.form}>
        <input type="hidden" name="next" value={next} />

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
            autoFocus
            defaultValue={email ?? ''}
            placeholder="you@example.com"
            className={styles.input}
          />
        </div>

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
            <Link href={`/signup?next=${encodeURIComponent(next)}`} className={styles.link}>
              Create an account
            </Link>
          </span>
          <Link href="/forgot" className={styles.link}>
            Forgot password?
          </Link>
        </div>
      </div>
    </>
  );
}

export function SignupForm({ next, name, email }: { next: string; name?: string; email?: string }) {
  return (
    <>
      <form action={signUpAction} className={styles.form}>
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
            defaultValue={name ?? ''}
            placeholder="Alex Taylor"
            className={styles.input}
          />
        </div>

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
            defaultValue={email ?? ''}
            placeholder="you@example.com"
            className={styles.input}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="password">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD}
            placeholder="••••••••"
            className={styles.input}
          />
          {/* Said before it is broken, not as an error afterwards. */}
          <span className={styles.hint}>At least {MIN_PASSWORD} characters.</span>
        </div>

        <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
      </form>

      <p className={styles.fine}>
        We use your address to sign you in and to send the alerts you ask for, and for nothing
        else. Every alert email has a one-click unsubscribe, and you can delete your saved
        searches and conversations at any time.
      </p>

      <div className={styles.meta}>
        Already have an account?{' '}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={styles.link}>
          Sign in
        </Link>
      </div>
    </>
  );
}
