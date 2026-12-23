'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MAX_NOTE_LENGTH } from '@repo/core/contacts/schema';
import { useToast } from '@/components/toast';
import { createNoteAction } from '@/lib/contact-actions';
import s from './leads.module.css';

/** The workspace's note line (ADR 0133): the contact profile's own action, which asks can() again. */
export function NoteBox({ contactId }: { contactId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [body, setBody] = useState('');
  return (
    <form
      className={s.noteForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        start(async () => {
          const r = await createNoteAction(contactId, body.trim());
          if (!r.ok) {
            toast({ title: 'Not saved', description: r.error, variant: 'error' });
            return;
          }
          setBody('');
          toast({ title: 'Note added', variant: 'success' });
          router.refresh();
        });
      }}
    >
      <input
        className={s.input}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={MAX_NOTE_LENGTH}
        placeholder="Add an agent or internal team note…"
        aria-label="New note"
      />
      <button type="submit" className={s.btnDark} disabled={pending || !body.trim()}>
        {pending ? 'Saving…' : 'Add note'}
      </button>
    </form>
  );
}
