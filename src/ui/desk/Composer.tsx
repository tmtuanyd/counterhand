import { Undo2 } from "lucide-react";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { canWorkOn } from "@/domain/permissions";
import type { OpenChat } from "@/server/views";
import type { Me } from "../App";
import { Button } from "../parts";
import { useAction } from "../useDesk";

export function Composer({ me, chat }: { me: Me; chat: OpenChat }) {
  const [text, setText] = useState("");
  const action = useAction();
  const { id: conversationId, handler, handoverReason, writing } = chat;
  const mayWork = canWorkOn(me, chat);
  const isMine = handler === "person" && chat.assigneeId === me.id;

  const send = () => {
    const words = text.trim();
    if (!words || action.isPending) return;
    // The text stays until the server has it, so nothing is lost when it says no.
    action.mutate({ type: "reply", conversationId, text: words }, { onSuccess: () => setText("") });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  const sendWithEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };

  if (!mayWork) return <p className="border-t border-line px-4 py-4 text-sm text-muted">A colleague has this chat. Only they or an admin can write here.</p>;
  return (
    <div className="flex flex-col gap-2.5 border-t border-line px-4 py-3">
      {handler === "waiting" && (
        <p className="rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert-ink">
          <b className="font-semibold">Needs a person.</b> {handoverReason}
        </p>
      )}
      {writing.canWrite ? (
        <form onSubmit={submit} className="flex items-end gap-2">
          <textarea
            aria-label="Your message"
            rows={2}
            maxLength={2000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={sendWithEnter}
            placeholder={isMine ? "Write a message" : handler === "ai" ? "Write to take over from the assistant" : "Write to take this chat"}
            className="min-w-0 flex-1 resize-none rounded-xl border border-line bg-paper px-3 py-2 text-base lg:text-[15px]"
          />
          <Button type="submit" look="main" disabled={!text.trim() || action.isPending} className="min-h-11">
            Send
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted">{writing.reason}</p>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {!isMine && (
          <Button disabled={action.isPending} onClick={() => action.mutate({ type: "take_over", conversationId })}>
            Take over
          </Button>
        )}
        {handler !== "ai" && (
          <Button disabled={action.isPending} onClick={() => action.mutate({ type: "return_to_ai", conversationId })}>
            <Undo2 size={15} aria-hidden /> Give back to the assistant
          </Button>
        )}
        {!writing.canWrite && writing.canSendTemplate && (
          <Button look="main" disabled={action.isPending} onClick={() => action.mutate({ type: "send_template", conversationId })}>
            Send the approved template
          </Button>
        )}
      </div>
    </div>
  );
}
