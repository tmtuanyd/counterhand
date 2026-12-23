"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

const VISIBLE_MS = 6000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), VISIBLE_MS);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      {/* Always in the page, so a screen reader notices the text when it appears. */}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex justify-center lg:bottom-6">
        {message && <p className="arrive max-w-md rounded-xl border border-shell-line bg-shell-raised px-4 py-3 font-medium text-shell-ink shadow-lift">{message}</p>}
      </div>
    </ToastContext>
  );
}
