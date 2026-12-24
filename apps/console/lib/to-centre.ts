import { redirect } from 'next/navigation';

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || '';
const FOLDERS = new Set(['unread', 'mine', 'offers', 'general']);

/**
 * ADR 0135: the inbox, texts and new email moved into Communication Centre. Every old link (emails to agents, the
 * leads board, dashboards, bookmarks) lands on the same conversation there.
 */
export async function toCentre(surface: 'agency' | 'agent', from: 'inbox' | 'texts' | 'new', searchParams: Promise<Params>): Promise<never> {
  const sp = await searchParams;
  const base = surface === 'agency' ? '/communication' : '/my-communication';
  const qs = new URLSearchParams();
  if (from === 'new') {
    for (const k of ['contact', 'q', 'body']) if (one(sp[k])) qs.set(k, one(sp[k]));
    redirect(`${base}/new${qs.size ? `?${qs}` : ''}`);
  }
  if (from === 'inbox') {
    if (one(sp.thread)) qs.set('c', `email:${one(sp.thread)}`);
    if (FOLDERS.has(one(sp.folder))) qs.set('f', one(sp.folder));
  } else {
    if (one(sp.n) && one(sp.with)) qs.set('c', `sms:${one(sp.n)}:${one(sp.with)}`);
    else qs.set('ch', 'sms');
    if (one(sp.new) === '1') qs.set('new', 'sms');
  }
  redirect(`${base}${qs.size ? `?${qs}` : ''}`);
}
