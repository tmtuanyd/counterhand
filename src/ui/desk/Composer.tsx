import { ArrowUp, Undo2 } from "lucide-react";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { canWorkOn } from "@/domain/permissions";
import type { OpenChat } from "@/server/views";
import type { Me } from "../App";
import { Button } from "../kit/Button";
import { useAction } from "../useDesk";

export function Composer({ me, chat }: { me: Me; chat: OpenChat }) {
  const [text, setText] = useState("");
  // In a test chat the team plays both sides.
  const [isCustomer, setIsCustomer] = useState(chat.isTest);
  const action = useAction();
  const { id: conversationId, handler, handoverReason, writing } = chat;
  const isMine = handler === "person" && chat.assigneeId === me.id;

  const send = () => {
    const words = text.trim();
    if (!words || action.isPending) return;
    // The text stays until the server has it, so nothing is lost when it says no.
    action.mutate(isCustomer ? { type: "write_as_test", text: words } : { type: "reply", conversationId, text: words }, { onSuccess: () => setText("") });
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

  if (!canWorkOn(me, chat)) return <p className="border-t border-line px-5 py-4 text-muted">A colleague has this chat. Only they or an admin can write here.</p>;

  const actions = isCustomer ? null : (
    <>
      {!isMine && (
        <Button look="bare" disabled={action.isPending} onClick={() => action.mutate({ type: "take_over", conversationId })}>
          Take over
        </Button>
      )}
      {handler !== "ai" && (
        <Button look="bare" disabled={action.isPending} onClick={() => action.mutate({ type: "return_to_ai", conversationId })}>
          <Undo2 size={15} aria-hidden />
          <span>
            Give back<span className="sr-only @min-[480px]:not-sr-only"> to the assistant</span>
          </span>
        </Button>
      )}
    </>
  );
  return (
    <div className="mx-auto w-full max-w-[800px] px-3 pb-3 @min-[560px]:px-5 @min-[560px]:pb-4">
      {handler === "waiting" && (
        <p className="rounded-t-2xl border border-b-0 border-alert-line bg-alert-soft px-4 py-2.5 text-alert-ink">
          <b className="font-semibold">Needs a person.</b> {handoverReason}
        </p>
      )}
      {writing.canWrite || isCustomer ? (
        <form onSubmit={submit} className={`border border-line bg-raised shadow-card transition-colors focus-within:border-muted ${handler === "waiting" ? "rounded-b-2xl" : "rounded-2xl"}`}>
          <textarea
            name="message"
            aria-label={isCustomer ? "Message as the customer" : "Your message"}
            rows={1}
            maxLength={2000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={sendWithEnter}
            placeholder={isCustomer ? "Write as the customer…" : isMine ? "Write a message…" : handler === "ai" ? "Write to take over from the assistant…" : "Write to take this chat…"}
            className="block field-sizing-content max-h-40 min-h-11 w-full resize-none bg-transparent px-4 pt-3 text-base outline-none placeholder:text-muted @min-[560px]:text-[15px]"
          />
          <div className="flex items-center gap-1 p-1.5">
            {chat.isTest && <Sides isCustomer={isCustomer} onChange={setIsCustomer} />}
            {actions}
            <Button type="submit" look="main" disabled={!text.trim() || action.isPending} className="ml-auto">
              Send <ArrowUp size={16} aria-hidden />
            </Button>
          </div>
        </form>
      ) : (
        <div className={`border border-line bg-raised px-4 py-3 ${handler === "waiting" ? "rounded-b-2xl" : "rounded-2xl"}`}>
          <p className="text-muted">{writing.reason}</p>
          <div className="-ml-3 mt-2 flex flex-wrap items-center gap-1">
            {actions}
            {writing.canSendTemplate && (
              <Button look="main" disabled={action.isPending} onClick={() => action.mutate({ type: "send_template", conversationId })} className="ml-auto">
                Send the approved template
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Sides({ isCustomer, onChange }: { isCustomer: boolean; onChange: (isCustomer: boolean) => void }) {
  return (
    <div role="group" aria-label="Write as" className="flex rounded-[9px] bg-hover p-0.5">
      {[true, false].map((side) => (
        <button
          key={String(side)}
          type="button"
          aria-pressed={isCustomer === side}
          onClick={() => onChange(side)}
          className="min-h-8 rounded-[7px] px-2.5 text-[13px] font-medium text-muted transition-colors aria-pressed:bg-raised aria-pressed:text-ink aria-pressed:shadow-card"
        >
          {side ? "Customer" : "You"}
        </button>
      ))}
    </div>
  );
}
