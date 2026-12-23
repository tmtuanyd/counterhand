import { ArrowUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "../kit/Button";
import { FIELD } from "../kit/Form";
import { useAction } from "../useDesk";
import { onPlainClick, toHref, type Go } from "../useRoute";

/** Starts the test chat: the team writes as a customer and reads what the assistant would answer. */
export function TryIt({ chatId, go }: { /** The test chat, once there is one. */ chatId?: string; go: Go }) {
  const [text, setText] = useState("");
  const action = useAction();
  const send = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({ type: "write_as_test", text }, { onSuccess: ({ chatId }) => chatId && go({ chatId }) });
  };
  return (
    <form onSubmit={send} className="w-full rounded-2xl bg-wash p-4">
      <label htmlFor="try-it" className="font-semibold">
        Try the assistant
      </label>
      <p className="text-muted">Write what a customer would ask. Nothing is sent to anybody.</p>
      <div className="mt-3 flex gap-2">
        <input id="try-it" required maxLength={500} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} placeholder="Do you deliver?" className={FIELD} />
        <Button type="submit" look="main" disabled={!text.trim() || action.isPending} className="min-h-10">
          Ask <ArrowUp size={16} aria-hidden />
        </Button>
      </div>
      {chatId && (
        <a href={toHref({ chatId })} onClick={onPlainClick(() => go({ chatId }))} className="mt-3 inline-block font-semibold underline underline-offset-4">
          Open the test chat
        </a>
      )}
    </form>
  );
}
