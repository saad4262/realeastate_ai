'use client';

import { useEffect, useState } from 'react';

/**
 * The design's time stamps — "2m ago", "28 Dec, 11:04 AM", "28 Dec", "Today, 10:15 AM" — in the reader's own zone.
 * The server draws Sydney time (the admin's zone); the browser redraws in its own once mounted, as LocalTime does.
 */

export type StampStyle = 'ago' | 'dayTime' | 'day' | 'date' | 'relativeDay';

/** en-AU writes "Sept"; the design writes "Sep". */
const sep = (t: string) => t.replace('Sept', 'Sep');

function fmt(iso: string, style: StampStyle, timeZone: string | undefined, now: number): string {
  return sep(raw(iso, style, timeZone, now));
}

function raw(iso: string, style: StampStyle, timeZone: string | undefined, now: number): string {
  const at = new Date(iso);
  const day = new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', timeZone }).format(at);
  const clock = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', timeZone }).format(at).toUpperCase();
  if (style === 'day') return day;
  if (style === 'date') return new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric', timeZone }).format(at);
  if (style === 'dayTime') return `${day}, ${clock}`;
  if (style === 'relativeDay') {
    const key = (t: number) => new Intl.DateTimeFormat('en-AU', { dateStyle: 'short', timeZone }).format(new Date(t));
    if (key(at.getTime()) === key(now)) return `Today, ${clock}`;
    if (key(at.getTime()) === key(now - 86_400_000)) return 'Yesterday';
    return day;
  }
  const mins = Math.max(0, Math.round((now - at.getTime()) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  if (mins < 60 * 24 * 30) return `${Math.round(mins / 1440)}d ago`;
  return day;
}

export function Stamp({ at, style = 'dayTime' }: { at: Date | string; style?: StampStyle }) {
  const iso = typeof at === 'string' ? at : at.toISOString();
  const [text, setText] = useState(() => fmt(iso, style, 'Australia/Sydney', Date.parse(iso) + (style === 'ago' ? 60_000 : 0)));
  useEffect(() => setText(fmt(iso, style, undefined, Date.now())), [iso, style]);
  return <time dateTime={iso}>{text}</time>;
}
