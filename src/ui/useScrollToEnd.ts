import { useEffect, useRef, type RefObject } from "react";

/** Keeps the newest entry of a list in view whenever `change` differs. */
export function useScrollToEnd<Element extends HTMLElement>(change: string): RefObject<Element | null> {
  const ref = useRef<Element>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would take for a cleanup function.
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
  }, [change]);
  return ref;
}
