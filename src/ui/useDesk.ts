import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { DeskView } from "@/server/views";
import { api, ApiError, type DeskQuery } from "./api";
import { useToast } from "./Toast";

export interface RealtimeConfig {
  url: string;
  key: string;
  topic: string;
}

const deskKey = ({ chatId, scriptId }: DeskQuery) => ["desk", chatId, scriptId] as const;

interface Start {
  desk: DeskView;
  chatId: string | null;
}

/** The desk, kept fresh: at once through Supabase Realtime where it is connected, by asking again otherwise. */
export function useDesk(query: DeskQuery, { desk: initial, chatId: initialChatId }: Start, realtime: RealtimeConfig | null): DeskView {
  const client = useQueryClient();
  const isListening = useRealtime(realtime);
  const { data, error } = useQuery({
    queryKey: deskKey(query),
    queryFn: async () => {
      const known = client.getQueryData<DeskView>(deskKey(query));
      return (await api.desk(query, known?.revision)) ?? known ?? initial;
    },
    initialData: query.chatId === initialChatId && query.scriptId === (initial.phone?.scriptId ?? "") ? initial : undefined,
    placeholderData: keepPreviousData,
    // Realtime only says "something changed", and a lost connection says nothing. So a slow check stays.
    refetchInterval: ({ state }) => (isBusy(state.data) ? 700 : isListening ? 20_000 : 2_500),
    retry: (count, failure) => count < 3 && !(failure instanceof ApiError && failure.status === 401),
  });
  // The session is gone. A demo is deleted after a day, and the start page offers a new one. A team member has to sign in.
  const hasExpired = error instanceof ApiError && error.status === 401;
  const isDemo = initial.phone !== null;
  useEffect(() => {
    if (hasExpired) window.location.assign(isDemo ? "/" : "/sign-in");
  }, [hasExpired, isDemo]);
  return data ?? initial;
}

function isBusy(desk: DeskView | undefined): boolean {
  if (!desk) return false;
  return Boolean(desk.phone?.isTyping || desk.phone?.webhooks.some(({ isHandled }) => !isHandled) || desk.open?.isAnswering);
}

function useRealtime(config: RealtimeConfig | null): boolean {
  const client = useQueryClient();
  const [isListening, setIsListening] = useState(false);
  const { url, key, topic } = config ?? {};
  useEffect(() => {
    if (!url || !key || !topic) return;
    let close: (() => void) | undefined;
    let isGone = false;
    // Loaded only where it is used: the demo without Supabase does not pay for it.
    void import("@supabase/realtime-js").then(({ RealtimeClient }) => {
      if (isGone) return;
      const socket = new RealtimeClient(`${url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: key } });
      socket
        .channel(topic)
        .on("broadcast", { event: "changed" }, () => void client.invalidateQueries({ queryKey: ["desk"] }))
        .subscribe((status) => setIsListening(status === "SUBSCRIBED"));
      close = () => void socket.disconnect();
    });
    return () => {
      isGone = true;
      close?.();
    };
  }, [client, url, key, topic]);
  return isListening;
}

/** Runs a change, shows what went wrong, and fetches the desk again. A form that shows its own problems says so. */
export function useChange<Input, Result>(change: (input: Input) => Promise<Result>, { isShownInPlace = false } = {}) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: change,
    onError: (error) => !isShownInPlace && toast(error.message),
    onSettled: () => client.invalidateQueries(),
  });
}

export function useAction(options?: { isShownInPlace: boolean }) {
  return useChange(api.act, options);
}
