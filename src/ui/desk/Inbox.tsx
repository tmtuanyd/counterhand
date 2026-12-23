import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { formatWhen } from "@/domain/time";
import type { ChatRow } from "@/server/views";
import { ChannelIcon, NeedsPerson } from "../parts";
import type { DeskProps } from "./Desk";
import { Thread } from "./Thread";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "person", label: "Needs a person" },
  { id: "mine", label: "Mine" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

const needsPerson = ({ handler, hasDraftOrder }: ChatRow) => handler === "waiting" || hasDraftOrder;

export function Inbox({ me, desk, onOpenChat, onPickCustomer }: DeskProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [isReading, setIsReading] = useState(false);
  const chats = desk.chats.filter((chat) => filter === "all" || (filter === "person" ? needsPerson(chat) : chat.assigneeId === me.id));
  const open = (id: string) => {
    onOpenChat(id);
    setIsReading(true);
  };
  // On a phone there is room for the list or the chat, not both.
  return (
    <div className="flex min-h-0 flex-1">
      <div className={`${isReading ? "hidden" : "flex"} w-full flex-col border-line md:flex md:w-[272px] md:shrink-0 md:border-r`}>
        <div className="flex gap-1 p-3" role="group" aria-label="Show">
          {FILTERS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className="min-h-8 rounded-full px-3 text-sm text-muted hover:bg-soft aria-pressed:bg-tint aria-pressed:font-medium aria-pressed:text-ink">
              {label}
            </button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {chats.length === 0 && <li className="px-3 py-6 text-sm text-muted">{filter === "mine" ? "You have no chats. Open one and take it over." : "No chat is waiting for a person."}</li>}
          {chats.map((chat) => (
            <li key={chat.id}>
              <button
                type="button"
                aria-current={desk.open?.id === chat.id}
                onClick={() => open(chat.id)}
                className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left hover:bg-soft aria-[current=true]:bg-paper aria-[current=true]:shadow-sm"
              >
                <span className="flex items-center gap-2">
                  <ChannelIcon channel={chat.channel} size={15} />
                  <span className={`min-w-0 flex-1 truncate ${chat.isUnread ? "font-semibold" : "font-medium"}`}>{chat.customer}</span>
                  <time dateTime={chat.lastMessageAt} className="shrink-0 text-xs text-muted">
                    {formatWhen(new Date(chat.lastMessageAt), new Date(desk.now))}
                  </time>
                </span>
                <span className="w-full truncate text-sm text-muted">{chat.lastMessageText}</span>
                <Handler chat={chat} desk={desk} />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${isReading ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
        {isReading && (
          <button type="button" onClick={() => setIsReading(false)} className="flex min-h-11 items-center gap-1.5 px-4 text-sm font-medium md:hidden">
            <ArrowLeft size={16} aria-hidden /> All chats
          </button>
        )}
        {desk.open ? <Thread key={desk.open.id} me={me} desk={desk} chat={desk.open} /> : <Start desk={desk} onOpen={open} onPickCustomer={onPickCustomer} />}
      </div>
    </div>
  );
}

function Handler({ chat, desk }: { chat: ChatRow; desk: DeskProps["desk"] }) {
  if (chat.handler === "waiting") return <span className="mt-0.5"><NeedsPerson>Needs a person</NeedsPerson></span>;
  if (chat.hasDraftOrder) return <span className="mt-0.5"><NeedsPerson>Order to confirm</NeedsPerson></span>;
  if (chat.isAnswering) return <span className="text-xs text-muted">Assistant is answering</span>;
  const owner = desk.people.find(({ id }) => id === chat.assigneeId);
  return <span className="text-xs text-muted">{owner ? owner.name : "Assistant"}</span>;
}

interface StartProps {
  desk: DeskProps["desk"];
  onOpen: (chatId: string) => void;
  onPickCustomer: DeskProps["onPickCustomer"];
}

function Start({ desk, onOpen, onPickCustomer }: StartProps) {
  if (!onPickCustomer) return <p className="m-auto max-w-xs p-6 text-center text-muted">Open a chat from the list. New messages appear here as they arrive.</p>;
  const waiting = desk.chats.find(needsPerson);
  const ideas = [
    { title: "Sell a bike", text: "Send Imogen's messages from the phone, up to a booked test ride.", onClick: () => onPickCustomer("commuter") },
    { title: "Turn a comment into a chat", text: "Theo asks for a price under a post and gets a private message.", onClick: () => onPickCustomer("comment") },
    { title: "Try to trick the assistant", text: "Dana claims a 40% discount that nobody approved.", onClick: () => onPickCustomer("haggler") },
    ...(waiting ? [{ title: "Step in yourself", text: `${waiting.customer} needs a person. Open the chat and answer.`, onClick: () => onOpen(waiting.id) }] : []),
  ];
  return (
    <div className="m-auto flex w-full max-w-md flex-col gap-3 p-6">
      <h2 className="text-2xl">Four things to try</h2>
      <ul className="flex flex-col divide-y divide-line border-y border-line">
        {ideas.map(({ title, text, onClick }) => (
          <li key={title}>
            <button type="button" onClick={onClick} className="group w-full py-3 text-left">
              <span className="font-medium underline-offset-2 group-hover:underline">{title}</span>
              <span className="block text-sm text-muted">{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
