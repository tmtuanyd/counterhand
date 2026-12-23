import { useSearchParams } from "next/navigation";
import { useCallback, type MouseEvent } from "react";

export const VIEWS = ["inbox", "pipeline", "numbers", "catalogue", "connections"] as const;
export type View = (typeof VIEWS)[number];

export const FILTERS = ["all", "person", "mine"] as const;
export type Filter = (typeof FILTERS)[number];

export interface Route {
  view: View;
  chatId: string | null;
  filter: Filter;
}

/** What is open lives in the address: reload, Back, a second tab and a link to a colleague all show the same. */
export function useRoute() {
  const params = useSearchParams();
  const route: Route = {
    view: VIEWS.find((view) => view === params.get("view")) ?? "inbox",
    chatId: params.get("chat"),
    filter: FILTERS.find((filter) => filter === params.get("show")) ?? "all",
  };
  // Next.js follows the browser's own history, without asking the server for the page again.
  const go = useCallback((next: Partial<Route>) => {
    const href = toHref(next);
    // The same place twice would make Back seem broken.
    if (href !== window.location.pathname + window.location.search) window.history.pushState(null, "", href);
  }, []);
  return { route, go };
}

export type Go = ReturnType<typeof useRoute>["go"];

/** Only what differs from the start is written down, so the plain address stays plain. */
export function toHref({ view = "inbox", chatId, filter = "all" }: Partial<Route>): string {
  const params = new URLSearchParams();
  if (view !== "inbox") params.set("view", view);
  if (filter !== "all") params.set("show", filter);
  if (chatId) params.set("chat", chatId);
  return params.size > 0 ? `/?${params}` : "/";
}

/** For real links that stay in the page. Opening one in a new tab still works. */
export function onPlainClick(act: () => void) {
  return (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    act();
  };
}
