import { fetchHead, sniffMatches } from '../media/sniff';
import { SOCIAL_MEDIA_TYPES } from './post-schema';

/**
 * ADR 0117: the PRIVATE `social-media` bucket. SERVER ONLY — every call sends the service role key. The documents
 * bucket's pattern (ADR 0053): the browser PUTs to a signed upload URL for one key; the server HEADs and sniffs the
 * object before a post may use it. Meta fetches a photo or video from a signed link that works for a day (a
 * container may wait that long); LinkedIn and TikTok get the bytes from us, a range at a time.
 */

export class SocialStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SocialStorageError';
  }
}

function bucket(env: NodeJS.ProcessEnv = process.env): string {
  return env.SUPABASE_SOCIAL_BUCKET?.trim() || 'social-media';
}

function root(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url) throw new SocialStorageError('Media storage is not configured');
  return `${url.replace(/\/+$/, '')}/storage/v1`;
}

function headers(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new SocialStorageError('Media storage is not configured');
  return { Authorization: `Bearer ${key}`, apikey: key };
}

const objectUrl = (key: string) => `${root()}/object/${bucket()}/${key}`;

export function socialStorageConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL?.trim() && env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/** A one-shot upload URL for exactly this key (Supabase scopes the token to the path it was signed for). */
export async function signSocialUpload(key: string): Promise<{ uploadUrl: string; token: string }> {
  const endpoint = `${root()}/object/upload/sign/${bucket()}/${key}`;
  const res = await fetch(endpoint, { method: 'POST', headers: headers(), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new SocialStorageError(`Storage refused to sign the upload (HTTP ${res.status})`);
  const body = (await res.json()) as { url?: string; token?: string };
  const token = body.token ?? new URL(body.url ?? '', 'http://x').searchParams.get('token');
  if (!token) throw new SocialStorageError('Storage signed the upload without a token');
  return { uploadUrl: endpoint, token };
}

/** What is really at this key — asked of storage, never taken from the browser. Null: nothing there. */
export async function describeSocialObject(key: string): Promise<{ contentType: string; bytes: number } | null> {
  const res = await fetch(objectUrl(key), { method: 'HEAD', headers: headers(), signal: AbortSignal.timeout(15_000) });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new SocialStorageError(`Storage could not be read (HTTP ${res.status})`);
  const contentType = (res.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  const bytes = Number(res.headers.get('content-length') ?? '0');
  const type = SOCIAL_MEDIA_TYPES[contentType];
  if (!type) throw new SocialStorageError('Only JPEG photos and MP4 or MOV videos can be posted');
  if (!Number.isFinite(bytes) || bytes <= 0) throw new SocialStorageError('That upload arrived empty');
  if (bytes > type.maxBytes) throw new SocialStorageError(type.kind === 'image' ? 'Photos must be 8 MB or smaller' : 'Videos must be 200 MB or smaller');
  if (!sniffMatches(contentType, await fetchHead(objectUrl(key), headers()))) throw new SocialStorageError('That file is not the type it claims to be');
  return { contentType, bytes };
}

/** A link that opens the file for SECONDS — handed to Meta, which fetches it while it builds the post. */
export async function signSocialRead(key: string, seconds = 86_400): Promise<string> {
  const res = await fetch(`${root()}/object/sign/${bucket()}/${key}`, {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json' },
    body: JSON.stringify({ expiresIn: seconds }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new SocialStorageError(`Storage could not sign the link (HTTP ${res.status})`);
  const body = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const path = body.signedURL ?? body.signedUrl;
  if (!path) throw new SocialStorageError('Storage signed the link without a URL');
  return path.startsWith('http') ? path : `${root()}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Bytes `from`..`to` (inclusive) of the file — one upload part for LinkedIn or TikTok. */
export async function readSocialRange(key: string, from: number, to: number): Promise<Uint8Array> {
  const res = await fetch(objectUrl(key), { headers: { ...headers(), range: `bytes=${from}-${to}` }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new SocialStorageError(`Storage could not return the file (HTTP ${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // A server that ignores Range sends the whole file: take the slice asked for.
  return res.status === 206 ? bytes : bytes.subarray(from, to + 1);
}

/**
 * ADR 0119: a listing photo (the media bucket, read with the service key at `sourceUrl`) copied to `key` here, then
 * checked like any upload. Nothing is left behind when the check fails.
 */
export async function copyIntoSocial(sourceUrl: string, key: string): Promise<{ contentType: string; bytes: number }> {
  const src = await fetch(sourceUrl, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  if (!src.ok) throw new SocialStorageError(`A listing photo could not be read (HTTP ${src.status})`);
  const up = await fetch(objectUrl(key), {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'image/jpeg', 'x-upsert': 'false' },
    body: new Uint8Array(await src.arrayBuffer()),
    signal: AbortSignal.timeout(30_000),
  });
  if (!up.ok) throw new SocialStorageError(`Storage refused the photo (HTTP ${up.status})`);
  const d = await describeSocialObject(key).catch(async (err: unknown) => {
    await deleteSocialObject(key);
    throw err;
  });
  if (!d) throw new SocialStorageError('The photo did not arrive');
  return d;
}

/** Remove a file. Callers delete the ROW first: a file with no row is invisible; a row with no file is a broken post. */
export async function deleteSocialObject(key: string): Promise<boolean> {
  try {
    const res = await fetch(objectUrl(key), { method: 'DELETE', headers: headers(), signal: AbortSignal.timeout(15_000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** The storage calls the worker needs, as one object so tests hand in a fake. */
export type SocialStorage = { signedUrl: (key: string) => Promise<string>; readRange: (key: string, from: number, to: number) => Promise<Uint8Array> };
export const realSocialStorage: SocialStorage = { signedUrl: (key) => signSocialRead(key), readRange: readSocialRange };
