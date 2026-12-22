'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import s from './live-hub.module.css';

/** The design's toast: one dark line in the corner, gone after 2.6 s. */
const ToastContext = createContext<(message: string) => void>(() => {});

export function HubToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMessage(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 2600);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {message ? (
        <div role="status" aria-live="polite" className={s.toast}>
          <span className={`${s.i} ${s.i16}`} aria-hidden="true">check_circle</span>
          <span>{message}</span>
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useHubToast() {
  return useContext(ToastContext);
}
