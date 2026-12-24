'use client';

import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/toast';
import hub from '@/components/live-hub/live-hub.module.css';
import { sendSocialReplyAction } from '@/lib/comms-actions';
import { sendReplyAction } from '@/lib/mail-actions';
import { sendSmsAction } from '@/lib/phone-actions';
import { draftReplyAction } from '@/lib/reply-assist-actions';
import s from './comms.module.css';

/** Where a reply goes: back the way it came, through that channel's own action and checks (ADR 0135). */
export type ReplyTarget = { channel: 'email'; threadId: string } | { channel: 'sms'; to: string } | { channel: 'social'; identityId: string };

const Icon = ({ name, size = 18, className = '' }: { name: string; size?: 15 | 16 | 18; className?: string }) => (
  <span className={`${hub.i} ${hub[`i${size}`]} ${className}`} aria-hidden="true">{name}</span>
);

/**
 * The reply box under the thread. The text is cleared only once the server recorded the message: a refusal leaves
 * what was typed. ⌘/Ctrl + Enter sends. On email, "Use draft" asks the inbox assistant (ADR 0062) for a draft — a
 * button press, never automatic — and puts it in the box to edit; nothing is sent until Send.
 */
export function Composer({
  target,
  name,
  maxLength,
  assist,
  calendarHref,
  profileHref,
}: {
  target: ReplyTarget;
  name: string;
  maxLength: number;
  /** Email only, when this server offers the assistant: on, or off with the switch's own words. */
  assist: { on: boolean; offMessage: string | null } | null;
  calendarHref: string;
  profileHref: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [drafted, setDrafted] = useState(false);
  const [sending, startSend] = useTransition();
  const [drafting, startDraft] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);

  function send() {
    const text = body.trim();
    if (!text) {
      setError('Write a message first');
      return;
    }
    setError(null);
    startSend(async () => {
      const r =
        target.channel === 'email'
          ? await sendReplyAction(target.threadId, text)
          : target.channel === 'sms'
            ? await sendSmsAction(target.to, text).then((x) => (x.ok ? { ok: true as const, status: 'sent' as const, error: null } : x))
            : await sendSocialReplyAction(target.identityId, text);
      if (!r.ok) {
        setError(r.error);
        toast({ variant: 'error', title: 'Not sent', description: r.error });
        return;
      }
      // Recorded either way; a refused send is now a marked message in the thread.
      setBody('');
      setDrafted(false);
      if (r.status === 'failed') toast({ variant: 'warning', title: 'Saved, but not sent', description: r.error ?? 'The provider refused it. It is marked in the conversation.' });
      else toast({ variant: 'success', title: 'Sent', description: `Your reply is on its way to ${name}.` });
      router.refresh();
    });
  }

  function useDraft() {
    if (target.channel !== 'email') return;
    if (body.trim() && !drafted && !window.confirm('Replace what you have written with the assistant’s draft?')) return;
    setError(null);
    startDraft(async () => {
      const r = await draftReplyAction(target.threadId, 'friendly', '');
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setBody(r.body.slice(0, maxLength));
      setDrafted(true);
      box.current?.focus();
    });
  }

  return (
    <div className={s.composeArea}>
      {assist ? (
        <div className={s.suggest}>
          <span className={s.suggestText}>
            <Icon name="auto_awesome" size={16} className={s.blueIcon} />
            <span className={s.truncate}>
              {!assist.on ? assist.offMessage : drafted ? 'AI draft in the box — written by the assistant; check it before you send.' : 'AI Suggestion: a reply drafted from this conversation.'}
            </span>
          </span>
          {assist.on ? (
            <button type="button" className={s.useDraft} onClick={useDraft} disabled={drafting || sending}>
              {drafting ? 'Drafting…' : drafted ? 'Draft again' : 'Use draft'}
            </button>
          ) : null}
        </div>
      ) : null}
      <form
        className={s.composer}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          ref={box}
          rows={2}
          value={body}
          maxLength={maxLength}
          placeholder="Write a message..."
          aria-label={`Write a message to ${name}`}
          disabled={sending}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className={s.rowBetween}>
          <div className={s.composeTools}>
            <Link href={calendarHref} className={s.tool} aria-label="Book an inspection in the calendar" title="Book an inspection">
              <Icon name="calendar_today" />
            </Link>
            {profileHref ? (
              <Link href={profileHref} className={s.tool} aria-label={`Open ${name}’s profile and documents`} title="Profile and documents">
                <Icon name="description" />
              </Link>
            ) : null}
          </div>
          <button type="submit" className={s.send} disabled={sending || drafting}>
            <span>{sending ? 'Sending…' : 'Send'}</span>
            <Icon name="send" size={15} />
          </button>
        </div>
        {error ? (
          <p className={s.error} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
