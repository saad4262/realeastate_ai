import { useEffect, useRef, useState } from 'react';

// The browser's own speech recognition. TypeScript's DOM types do not have it, so: only what is used here.
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

/** What was in the box, then what has been heard so far. */
export function withSpoken(before: string, results: ArrayLike<ArrayLike<{ transcript: string }>>, max: number): string {
  const heard = Array.from(results, (r) => r[0]?.transcript.trim() ?? '').filter(Boolean).join(' ');
  return [before.trimEnd(), heard].filter(Boolean).join(' ').slice(0, max);
}

/**
 * Speaking into the message box. The words land in the box as they are heard and the person presses send; it stops by
 * itself after a pause. The sound goes to the browser's own service (Chrome's is Google's), never to our server.
 */
export function useDictation(onText: (text: string) => void, max: number) {
  // Known only in the browser, after the first paint, so the server's HTML and the first render agree.
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);

  /** Drops it at once: nothing heard after this reaches the box. */
  const cancel = () => {
    const was = current.current;
    current.current = null;
    if (!was) return;
    was.onresult = null;
    was.abort();
    setListening(false);
  };

  useEffect(() => {
    const w = window as unknown as SpeechWindow;
    setSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    return () => {
      if (current.current) current.current.onresult = null;
      current.current?.abort();
    };
  }, []);

  const toggle = (before: string) => {
    if (current.current) return current.current.stop();
    const w = window as unknown as SpeechWindow;
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Speech) return;
    const speech = new Speech();
    speech.lang = 'en-AU';
    speech.interimResults = true;
    speech.onresult = (event) => onText(withSpoken(before, event.results, max));
    speech.onerror = ({ error: code }) => {
      if (code === 'not-allowed' || code === 'service-not-allowed') setError('Your browser is blocking the microphone. Allow it for this site, then try again.');
      else if (code !== 'aborted' && code !== 'no-speech') setError('That did not work. Try again, or type your message.');
    };
    speech.onend = () => {
      if (current.current !== speech) return;
      current.current = null;
      setListening(false);
    };
    setError(null);
    current.current = speech;
    setListening(true);
    speech.start();
  };

  return { supported, listening, error, toggle, cancel };
}
