import { useEffect, useRef, type RefObject } from "react";

/** Opens a list at its newest entry, and glides to a new one whenever `change` differs. */
export function useScrollToEnd<Element extends HTMLElement>(change: string): RefObject<Element | null> {
  const ref = useRef<Element>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    // A list on the hidden side of a small screen has no height, and cannot scroll until it is shown.
    let height = 0;
    const observer = new ResizeObserver(() => {
      if (height === 0) list.scrollTo({ top: list.scrollHeight, behavior: "instant" });
      height = list.clientHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would take for a cleanup function.
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
  }, [change]);
  return ref;
}
