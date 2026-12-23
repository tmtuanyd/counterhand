import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import type { ChatRow } from "@/server/views";
import { AssistantAvatar, Avatar } from "../kit/Avatar";
import { CHANNELS } from "../kit/Channel";
import { NeedsPerson, Tag } from "../kit/Status";
import { useShop } from "../ShopContext";
import { FILTERS, onPlainClick, toHref, type Filter } from "../useRoute";
import { matches, needsPerson } from "./chats";
import type { DeskProps, InboxProps } from "./Desk";
import { Start } from "./Start";
import { Thread } from "./Thread";

const FILTER_NAMES: Record<Filter, string> = { all: "All", person: "Needs a person", mine: "Mine" };

export function Inbox(props: InboxProps) {
  const { me, desk, isReading, onBack, onPickCustomer, go } = props;
  // Where only one of the two fits, a new shop shows what to set up instead of an empty list.
  const showsList = !isReading && !isNewShop(props);
  // The width of the sheet decides, not of the window: the demo's phone may take a part of it.
  return (
    <div className="@container/inbox flex min-h-0 flex-1">
      <div className="flex min-h-0 w-full">
        <ChatList {...props} className={`${showsList ? "flex" : "hidden"} w-full @min-[720px]:flex @min-[720px]:w-[300px] @min-[720px]:shrink-0 @min-[720px]:border-r`} />
        <div className={`${showsList ? "hidden" : "flex"} min-w-0 flex-1 flex-col @min-[720px]:flex`}>
          {desk.open ? (
            <Thread key={desk.open.id} me={me} desk={desk} chat={desk.open} onBack={onBack} />
          ) : (
            <Start desk={desk} go={go} isNew={isNewShop(props)} onPickCustomer={onPickCustomer} />
          )}
        </div>
      </div>
    </div>
  );
}

const isNewShop = ({ desk, onPickCustomer }: InboxProps) => !onPickCustomer && desk.chats.every(({ isTest }) => isTest);

function ChatList({ me, desk, route, go, className }: DeskProps & { className: string }) {
  const { when } = useShop();
  const [search, setSearch] = useState("");
  const words = useDeferredValue(search.trim());
  const { filter } = route;
  const shown: Record<Filter, ChatRow[]> = {
    all: desk.chats,
    person: desk.chats.filter(needsPerson),
    mine: desk.chats.filter(({ assigneeId }) => assigneeId === me.id),
  };
  const chats = words ? shown[filter].filter((chat) => matches(chat, words)) : shown[filter];
  return (
    <div className={`${className} flex-col border-line bg-wash [--around:var(--wash)]`}>
      <header className="flex flex-col gap-3 px-4 pb-3 pt-5">
        <h1 className="text-xl">Inbox</h1>
        <label className="flex min-h-9 items-center gap-2 rounded-[9px] border border-line bg-raised px-2.5 text-muted transition-colors focus-within:border-muted">
          <Search size={16} aria-hidden className="shrink-0" />
          <input
            type="search"
            name="search"
            aria-label="Search chats"
            placeholder="Name, product or message…"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted @min-[720px]:text-sm"
          />
        </label>
        <div role="group" aria-label="Show" className="-mx-1 flex gap-0.5">
          {FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => go({ filter: id, chatId: route.chatId })}
              className="min-h-8 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium text-muted transition-colors hover:text-ink aria-pressed:bg-picked aria-pressed:text-ink"
            >
              {FILTER_NAMES[id]} <span className="font-normal tabular-nums">{shown[id].length}</span>
            </button>
          ))}
        </div>
      </header>
      <ul aria-label="Chats" className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {chats.length === 0 && <li className="px-2 py-6 text-muted">{words ? `Nothing found for “${words}”.` : EMPTY[filter]}</li>}
        {chats.map((chat) => (
          // Rows out of view cost no layout work.
          <li key={chat.id} className="[contain-intrinsic-size:auto_66px] [content-visibility:auto]">
            <a
              href={toHref({ chatId: chat.id, filter })}
              onClick={onPlainClick(() => go({ chatId: chat.id, filter }))}
              aria-current={desk.open?.id === chat.id}
              className="flex gap-3 rounded-xl px-2 py-2.5 transition-colors -outline-offset-2 hover:bg-hover aria-[current=true]:bg-picked"
            >
              <Avatar name={chat.customer} channel={chat.isTest ? undefined : chat.channel} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={`min-w-0 flex-1 truncate ${chat.isUnread ? "font-bold" : "font-semibold"}`}>{chat.customer}</span>
                  {chat.isTest ? <Tag>Test</Tag> : <span className="sr-only">{CHANNELS[chat.channel].name}</span>}
                  {chat.isUnread && (
                    <span className="size-2 shrink-0 self-center rounded-full bg-ink">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                  <time dateTime={chat.lastMessageAt} className="shrink-0 text-xs text-muted">
                    {when(chat.lastMessageAt, desk.now)}
                  </time>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`min-w-0 flex-1 truncate text-[13px] ${chat.isUnread ? "text-ink" : "text-muted"}`}>{chat.lastMessageText}</span>
                  <Owner chat={chat} people={desk.people} />
                </span>
                <Attention chat={chat} />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

const EMPTY: Record<Filter, string> = {
  all: "No chats yet. They appear here when a customer writes.",
  person: "Nobody is waiting for a person.",
  mine: "You have no chats. Open one and take it over.",
};

function Attention({ chat }: { chat: ChatRow }) {
  if (needsPerson(chat)) return <span className="mt-1.5 flex"><NeedsPerson>{chat.handler === "waiting" ? "Needs a person" : "Order to confirm"}</NeedsPerson></span>;
  if (chat.isAnswering) return <span className="mt-1.5 flex"><Tag tone="tide">Assistant is answering…</Tag></span>;
  return null;
}

/** Who has the chat, as a small face at the end of the row. */
function Owner({ chat, people }: { chat: ChatRow; people: DeskProps["desk"]["people"] }) {
  if (chat.handler === "waiting") return null;
  const owner = people.find(({ id }) => id === chat.assigneeId);
  return (
    <span title={owner?.name ?? "Assistant"} className="flex shrink-0">
      {owner ? <Avatar name={owner.name} size={18} /> : <AssistantAvatar size={18} />}
      <span className="sr-only">{owner?.name ?? "Assistant"}</span>
    </span>
  );
}
