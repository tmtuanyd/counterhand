import { ArrowLeft, Check, CheckCheck, CircleAlert, Clock3, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { canWorkOn } from "@/domain/permissions";
import { STAGES, type DeliveryStatus, type Stage } from "@/domain/types";
import type { DeskView, MessageView, OpenChat, RunView } from "@/server/views";
import type { Me } from "../App";
import { AssistantAvatar, Avatar } from "../kit/Avatar";
import { Button } from "../kit/Button";
import { CHANNELS } from "../kit/Channel";
import { Choice } from "../kit/Choice";
import { STAGE_NAMES } from "../names";
import { useShop } from "../ShopContext";
import { useAction } from "../useDesk";
import { useScrollToEnd } from "../useScrollToEnd";
import { Composer } from "./Composer";
import { Lead } from "./Lead";
import { StageDot } from "./StageDot";
import { Trace } from "./Trace";

interface Props {
  me: Me;
  desk: DeskView;
  chat: OpenChat;
  onBack: () => void;
}

export function Thread({ me, desk, chat, onBack }: Props) {
  const { mutate } = useAction();
  const { id, isUnread } = chat;
  // Only the person who handles a chat, or whoever opens a free one, clears its mark. The assistant's chats are read by nobody else.
  const canMark = isUnread && (chat.assigneeId === null || chat.assigneeId === me.id);
  useEffect(() => {
    if (canMark) mutate({ type: "mark_read", conversationId: id });
  }, [canMark, id, mutate]);
  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <Head me={me} desk={desk} chat={chat} onBack={onBack} />
      {/* What is known about the customer: above the chat, or next to it where the sheet is wide enough. */}
      <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] @min-[860px]:grid-cols-[minmax(0,1fr)_292px] @min-[860px]:grid-rows-1">
        <Lead me={me} desk={desk} chat={chat} />
        <div className="flex min-h-0 min-w-0 flex-col @min-[860px]:col-start-1 @min-[860px]:row-start-1">
          <Log chat={chat} />
          <Composer me={me} chat={chat} />
        </div>
      </div>
    </div>
  );
}

function Head({ me, desk, chat, onBack }: Props) {
  const action = useAction();
  const isLocked = !canWorkOn(me, chat) || action.isPending;
  const nobody = { value: "", label: chat.handler === "waiting" ? "Nobody yet" : "Assistant", isDisabled: chat.handler === "waiting", mark: chat.handler === "waiting" ? undefined : <AssistantAvatar size={20} /> };
  const handlers = [nobody, ...desk.people.map(({ id, name }) => ({ value: id, label: name, mark: <Avatar name={name} size={20} /> }))];
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-4 py-3 @min-[560px]:px-5">
      <div className="flex min-w-44 flex-1 items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to all chats" className="-ml-1.5 flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-hover @min-[720px]/inbox:hidden">
          <ArrowLeft size={19} aria-hidden />
        </button>
        <Avatar name={chat.customer} channel={chat.isTest ? undefined : chat.channel} size={40} />
        <div className="min-w-0">
          <h2 className="truncate text-[17px]">{chat.customer}</h2>
          <p className="truncate text-[13px] text-muted">{chat.isTest ? "Nothing is sent" : chat.isOptedOut ? "Asked not to be messaged" : CHANNELS[chat.channel].name}</p>
        </div>
      </div>
      <div className="flex min-w-0 gap-2 max-[420px]:w-full max-[420px]:*:flex-1">
        {chat.isTest && (
          <Button disabled={action.isPending} className="max-[420px]:flex-none!" onClick={() => action.mutate({ type: "clear_test" }, { onSuccess: onBack })}>
            <RotateCcw size={15} aria-hidden /> <span className="max-[420px]:sr-only">Clear</span>
          </Button>
        )}
        <Choice<Stage>
          label="Stage"
          value={chat.stage}
          isDisabled={isLocked}
          options={STAGES.map((stage) => ({ value: stage, label: STAGE_NAMES[stage], mark: <StageDot stage={stage} /> }))}
          onChange={(stage) => action.mutate({ type: "set_stage", conversationId: chat.id, stage })}
        />
        <Choice
          label="Handled by"
          value={chat.assigneeId ?? ""}
          isDisabled={isLocked}
          options={handlers}
          onChange={(value) => action.mutate(value === "" ? { type: "return_to_ai", conversationId: chat.id } : { type: "assign", conversationId: chat.id, personId: value })}
        />
      </div>
    </header>
  );
}

type Entry = { at: string; id: string } & ({ type: "message"; message: MessageView } | { type: "note"; text: string } | { type: "run"; run: RunView });
/** Within one moment: the question, the work on it, the answer. */
const rank = (entry: Entry) => (entry.type === "message" ? (entry.message.author === "customer" ? 0 : 2) : entry.type === "run" ? 1 : 3);

function toEntries({ messages, activity, runs }: OpenChat): Entry[] {
  return [
    ...messages.map((message) => ({ type: "message" as const, at: message.createdAt, id: message.id, message })),
    ...activity.map(({ id, actor, text, createdAt }) => ({ type: "note" as const, at: createdAt, id, text: `${actor} ${text}` })),
    ...runs.map((run) => ({ type: "run" as const, at: run.createdAt, id: run.id, run })),
  ].sort((a, b) => a.at.localeCompare(b.at) || rank(a) - rank(b));
}

function Log({ chat }: { chat: OpenChat }) {
  const { day: dayOf } = useShop();
  const entries = toEntries(chat);
  const lastRun = chat.runs.at(-1);
  const list = useScrollToEnd<HTMLDivElement>(`${entries.length} ${lastRun?.steps.length}`);
  return (
    <div ref={list} tabIndex={0} role="log" aria-label={`Chat with ${chat.customer}`} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 -outline-offset-2 @min-[560px]:px-5">
      <div className="mx-auto flex max-w-[760px] flex-col">
        {chat.comment && (
          <p className="mb-4 max-w-[82%] rounded-2xl border border-line px-3.5 py-2.5 text-[13px] text-muted">
            Began with the comment <span className="font-medium text-ink">&ldquo;{chat.comment.body}&rdquo;</span> on a post about the {chat.product}.
          </p>
        )}
        {entries.map((entry, index) => {
          const day = dayOf(entry.at);
          const before = entries[index - 1];
          const after = entries[index + 1];
          return (
            <div key={entry.id} className="contents">
              {(!before || day !== dayOf(before.at)) && <p className="mb-4 mt-1 self-center text-xs text-muted">{day}</p>}
              {entry.type === "note" && <p className="mb-4 max-w-[80%] self-center text-center text-xs text-muted">{entry.text}</p>}
              {entry.type === "run" && <Trace run={entry.run} isLatest={entry.id === lastRun?.id} />}
              {entry.type === "message" && <Message message={entry.message} isLast={!(after?.type === "message" && isSameSender(after.message, entry.message))} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const isSameSender = (a: MessageView, b: MessageView) => a.author === b.author && a.personName === b.personName;

const AUTHORS = { customer: null, ai: "Assistant", automation: "Automatic", person: null } as const;
const LOOK: Record<MessageView["author"], string> = {
  customer: "bg-hover",
  ai: "bg-tide-soft text-tide-ink",
  automation: "border border-tide-line text-tide-ink",
  person: "bg-action text-on-action",
};
const KINDS = { text: "", template: ", approved template", private_reply: ", private reply" } as const;

function Message({ message, isLast }: { message: MessageView; isLast: boolean }) {
  const { author, personName, kind, body, status, error, createdAt } = message;
  const { time } = useShop();
  const isCustomer = author === "customer";
  const who = personName ?? AUTHORS[author];
  const hasFailed = status === "failed";
  return (
    <div className={`arrive flex max-w-[82%] flex-col ${isCustomer ? "items-start self-start" : "items-end self-end"} ${isLast ? "mb-4" : "mb-1"}`}>
      <p className={`whitespace-pre-line break-words rounded-[18px] px-3.5 py-2.5 text-[15px] leading-normal ${LOOK[author]} ${isLast ? (isCustomer ? "rounded-bl-[5px]" : "rounded-br-[5px]") : ""}`}>{body}</p>
      {(isLast || hasFailed) && (
        <p className="mt-1 flex items-center gap-1.5 px-1 text-xs text-muted">
          {who && <span className="font-medium">{`${who}${KINDS[kind]}`}</span>}
          <time dateTime={createdAt}>{time(createdAt)}</time>
          {!isCustomer && !hasFailed && <Delivery status={status} />}
          {hasFailed && (
            <span className="inline-flex items-center gap-1 font-medium text-bad">
              <CircleAlert size={14} aria-hidden /> Not sent. {error}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

function Delivery({ status }: { status: DeliveryStatus }) {
  const Icon = status === "queued" ? Clock3 : status === "sent" ? Check : CheckCheck;
  return (
    <span title={status === "queued" ? "Sending" : `${status[0]?.toUpperCase()}${status.slice(1)}`}>
      <Icon size={15} aria-hidden className={status === "read" ? "text-tide" : ""} />
      <span className="sr-only">{status === "queued" ? "sending" : status}</span>
    </span>
  );
}
