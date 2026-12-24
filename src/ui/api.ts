import type { DeskAction } from "@/server/desk";
import type { StatsView } from "@/server/stats";
import type { DeskView, ShopView } from "@/server/views";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<Result>(path: string, init?: { body: unknown }): Promise<Result> {
  const response = await fetch(path, init && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) }).catch(() => {
    throw new ApiError("You are offline, or the server cannot be reached.", 0);
  });
  const text = await response.text();
  const answer: unknown = text.startsWith("{") || text === "null" ? JSON.parse(text) : null;
  if (response.ok) return answer as Result;
  const message = (answer as { error?: { message?: string } } | null)?.error?.message;
  throw new ApiError(message ?? "Something went wrong. Please try again.", response.status);
}

export interface DeskQuery {
  chatId: string | null;
  scriptId: string;
}

export const api = {
  /** Null when nothing has changed since `since`. */
  desk({ chatId, scriptId }: DeskQuery, since: number | undefined): Promise<DeskView | null> {
    const query = new URLSearchParams({ phone: scriptId });
    if (chatId) query.set("chat", chatId);
    if (since !== undefined) query.set("since", String(since));
    return request(`/api/desk?${query}`);
  },
  shop: () => request<ShopView>("/api/shop"),
  stats: () => request<StatsView>("/api/stats"),
  act: (action: DeskAction) => request<{ link: string | null; chatId: string | null }>("/api/desk", { body: action }),
  writeAsCustomer: (script: string, text: string | null) => request<null>("/api/phone", { body: { script, text } }),
  skipClock: (to: "next_follow_up" | "tomorrow") => request<null>("/api/clock", { body: { to } }),
  demo: (action: { type: "start" } | { type: "switch_person"; personId: string } | { type: "start_over" }) => request<null>("/api/demo", { body: action }),
  signIn: (email: string, password: string) => request<null>("/api/sign-in", { body: { email, password } }),
  signOut: () => request<null>("/api/sign-out", { body: {} }),
  open: (body: { code: string; shop: string; name: string; email: string; currency: string; timeZone: string }) => request<{ path: string }>("/api/open", { body }),
  chooseAccount: (id: string) => request<null>("/api/connect", { body: { id } }),
  welcome: (body: { type: string; token: string; password: string }) => request<null>("/api/welcome", { body }),
};
