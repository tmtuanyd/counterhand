import { useEffect } from "react";
import { formatDay, formatTime } from "@/domain/time";
import type { DeskView, MessageView, OpenChat } from "@/server/views";
import type { Me } from "../App";
import { ChannelIcon, CHANNELS } from "../parts";
import { useAction } from "../useDesk";
import { useScrollToEnd } from "../useScrollToEnd";
import { Composer } from "./Composer";
import { LeadBar } from "./LeadBar";

interface Props {
  me: Me;
  desk: DeskView;
  chat: OpenChat;
}

type Entry = { at: string; id: string } & ({ type: "message"; message: MessageView } | { type: "note"; text: string });

export function Thread({ me, desk, chat }: Props) {
  const { mutate } = useAction();
  const { id, isUnread, messages, activity } = chat;
  const list = useScrollToEnd<HTMLDivElement>(`${messages.length} ${activity.length}`);
  // Only the person who handles a chat, or whoever opens a free one, clears its mark. The assistant's chats are read by nobody else.
  const canMark = isUnread && (chat.assigneeId === null || chat.assigneeId === me.id);
  useEffect(() => {
    if (canMark) mutate({ type: "mark_read", conversationId: id });
  }, [canMark, id, mutate]);

  const entries: Entry[] = [
    ...messages.map((message) => ({ type: "message" as const, at: message.createdAt, id: message.id, message })),
    ...activity.map(({ id: noteId, actor, text, createdAt }) => ({ type: "note" as const, at: createdAt, id: noteId, text: `${actor} ${text}` })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-4 pt-3">
        <ChannelIcon channel={chat.channel} size={18} />
        <h2 className="text-xl">{chat.customer}</h2>
        <span className="text-sm text-muted">{CHANNELS[chat.channel].name}</span>
      </div>
      <LeadBar me={me} desk={desk} chat={chat} />
      <div ref={list} tabIndex={0} role="log" aria-label={`Chat with ${chat.customer}`} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-4">
        {chat.comment && (
          <p className="max-w-[80%] rounded-xl border border-line px-3 py-2 text-sm text-muted">
            Began with the comment &ldquo;{chat.comment.body}&rdquo; on a post about the {chat.product}.
          </p>
        )}
        {entries.map((entry, index) => {
          const day = formatDay(new Date(entry.at));
          const isNewDay = index === 0 || day !== formatDay(new Date(entries[index - 1]?.at ?? entry.at));
          return (
            <div key={entry.id} className="contents">
              {isNewDay && <p className="self-center text-xs text-muted">{day}</p>}
              {entry.type === "note" ? <p className="self-center text-center text-xs text-muted">{entry.text}</p> : <Message message={entry.message} />}
            </div>
          );
        })}
        {chat.isAnswering && <p className="self-end text-sm text-muted">The assistant is answering</p>}
      </div>
      <Composer me={me} chat={chat} />
    </div>
  );
}

const AUTHORS = { customer: null, ai: "Assistant", automation: "Automatic", person: null } as const;
const LOOK: Record<MessageView["author"], string> = {
  customer: "self-start rounded-bl-md bg-soft",
  ai: "self-end rounded-br-md bg-tint",
  automation: "self-end rounded-br-md border border-line bg-paper",
  person: "self-end rounded-br-md bg-action text-on-action",
};
const KINDS = { text: "", template: ", approved template", private_reply: ", private reply to a comment" } as const;

function Message({ message }: { message: MessageView }) {
  const { author, personName, kind, body, status, error, createdAt } = message;
  const isCustomer = author === "customer";
  const who = personName ?? AUTHORS[author];
  return (
    <div className={`arrive flex max-w-[82%] flex-col ${isCustomer ? "self-start" : "items-end self-end"}`}>
      <p className={`whitespace-pre-line rounded-2xl px-3.5 py-2 ${LOOK[author]}`}>{body}</p>
      <p className="mt-0.5 px-1 text-xs text-muted">
        {who && `${who}${KINDS[kind]}, `}
        {formatTime(new Date(createdAt))}
        {!isCustomer && status !== "failed" && `, ${status === "queued" ? "sending" : status}`}
        {status === "failed" && <span className="font-medium text-bad"> Not sent. {error}</span>}
      </p>
    </div>
  );
}
