import { CalendarCheck, Clock, ShoppingBag } from "lucide-react";
import { missingFacts } from "@/domain/lead";
import { formatMoney } from "@/domain/money";
import { canWorkOn } from "@/domain/permissions";
import { formatWhen } from "@/domain/time";
import { STAGES, type Stage } from "@/domain/types";
import type { DeskView, OpenChat } from "@/server/views";
import type { Me } from "../App";
import { Button } from "../parts";
import { useAction } from "../useDesk";
import { STAGE_NAMES } from "./stages";

/** What a salesperson wants to know before they write: who has the chat, how far it is, and what the customer needs. */
export function LeadBar({ me, desk, chat }: { me: Me; desk: DeskView; chat: OpenChat }) {
  const action = useAction();
  const mayChange = canWorkOn(me, chat);
  const { use, riderHeightCm, budget, timing } = chat.facts;
  const facts = [chat.product, use, riderHeightCm && `${riderHeightCm} cm`, budget && `budget ${formatMoney(budget)}`, timing].filter(Boolean);
  const missing = missingFacts(chat.facts);
  const { booking, order } = chat;
  return (
    <div className="flex flex-col gap-2 border-b border-line px-4 pb-3 pt-2 text-sm">
      <p>
        {facts.length > 0 ? facts.join(", ") : "Nothing known yet"}
        {missing.length > 0 && <span className="text-muted">. Still open: {missing.join(", ")}</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Stage"
          value={chat.stage}
          disabled={!mayChange || action.isPending}
          onChange={(event) => action.mutate({ type: "set_stage", conversationId: chat.id, stage: event.target.value as Stage })}
          className="min-h-9 rounded-lg border border-line bg-paper px-2"
        >
          {STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {STAGE_NAMES[stage]}
            </option>
          ))}
        </select>
        <select
          aria-label="Handled by"
          value={chat.assigneeId ?? ""}
          disabled={!mayChange || action.isPending}
          onChange={({ target: { value } }) => action.mutate(value === "" ? { type: "return_to_ai", conversationId: chat.id } : { type: "assign", conversationId: chat.id, personId: value })}
          className="min-h-9 rounded-lg border border-line bg-paper px-2"
        >
          {chat.handler === "waiting" ? (
            <option value="" disabled>
              Nobody yet
            </option>
          ) : (
            <option value="">Assistant</option>
          )}
          {desk.people.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {chat.nextFollowUpAt && (
          <span className="inline-flex items-center gap-1 text-muted">
            <Clock size={14} aria-hidden /> Follow-up {formatWhen(new Date(chat.nextFollowUpAt), new Date(desk.now))}
          </span>
        )}
        {chat.isOptedOut && <span className="text-muted">Asked not to be messaged</span>}
      </div>
      {booking && (
        <p className="flex items-center gap-1.5">
          <CalendarCheck size={15} aria-hidden /> {booking.kind === "call" ? "Call" : "Test ride"} on {booking.when}
        </p>
      )}
      {order && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex items-center gap-1.5">
            <ShoppingBag size={15} aria-hidden /> {order.number}: {order.quantity} {order.product}, {order.delivery}, {formatMoney(order.total)}
          </p>
          {order.status === "confirmed" ? (
            <span className="font-medium text-good">Confirmed</span>
          ) : (
            <Button look="main" disabled={!mayChange || action.isPending} onClick={() => action.mutate({ type: "confirm_order", conversationId: chat.id })}>
              Confirm order
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
