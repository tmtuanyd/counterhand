import { CalendarCheck, ShoppingBag } from "lucide-react";
import type { ReactNode } from "react";
import { missingFacts } from "@/domain/lead";
import { canWorkOn } from "@/domain/permissions";
import type { DeskView, OpenChat } from "@/server/views";
import type { Me } from "../App";
import { BikeDrawing } from "../BikeDrawing";
import { Button } from "../kit/Button";
import { Tag } from "../kit/Status";
import { useShop } from "../ShopContext";
import { useAction } from "../useDesk";

/** What a salesperson wants to know before they write: what the customer needs, and what was agreed. */
export function Lead({ me, desk, chat }: { me: Me; desk: DeskView; chat: OpenChat }) {
  const { money, day, time, when } = useShop();
  const { need, details, budget, timing } = chat.facts;
  const missing = missingFacts(chat.facts);
  const { closesAt, canWrite } = chat.writing;
  const facts: { name: string; value: string | false | undefined; isWideOnly?: boolean }[] = [
    { name: "Product", value: chat.product ?? undefined },
    { name: "For", value: need },
    { name: "Details", value: details },
    { name: "Budget", value: budget !== undefined && money(budget) },
    { name: "When", value: timing },
    { name: "Follow-up", value: chat.nextFollowUpAt !== null && `${when(chat.nextFollowUpAt, desk.now)}, if quiet` },
    { name: "Replies until", value: canWrite && closesAt !== null && `${day(closesAt)}, ${time(closesAt)}`, isWideOnly: true },
  ];
  const known = facts.filter(({ value }) => value);
  return (
    <aside
      aria-label="About this lead"
      tabIndex={0}
      className="flex max-h-[34svh] flex-col gap-2.5 overflow-y-auto border-b border-line px-4 py-3 -outline-offset-2 @min-[560px]:px-5 @min-[860px]:col-start-2 @min-[860px]:row-start-1 @min-[860px]:max-h-none @min-[860px]:gap-5 @min-[860px]:border-b-0 @min-[860px]:border-l @min-[860px]:py-5"
    >
      {me.isDemo && chat.sku && (
        <div className="hidden rounded-2xl bg-wash px-6 py-4 @min-[860px]:block">
          <BikeDrawing sku={chat.sku} className="w-full" />
        </div>
      )}
      <div>
        <h3 className="mb-2.5 hidden text-[15px] @min-[860px]:block">What we know</h3>
        {known.length > 0 && (
          <dl className="flex flex-wrap gap-x-5 gap-y-1 @min-[860px]:flex-col @min-[860px]:gap-y-2">
            {known.map(({ name, value, isWideOnly }) => (
              <div key={name} className={`${isWideOnly ? "hidden @min-[860px]:flex" : "flex"} gap-1.5 @min-[860px]:justify-between @min-[860px]:gap-4`}>
                <dt className="shrink-0 text-muted">{name}</dt>
                <dd className="font-medium @min-[860px]:text-right">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {missing.length > 0 && <p className="mt-1 text-muted @min-[860px]:mt-3">Still to ask: {missing.join(", ")}.</p>}
      </div>
      <Agreed me={me} chat={chat} />
    </aside>
  );
}

function Agreed({ me, chat }: { me: Me; chat: OpenChat }) {
  const action = useAction();
  const { shop, money } = useShop();
  const { booking, order } = chat;
  if (!booking && !order) return null;
  const confirm =
    order?.status === "confirmed" ? (
      <Tag tone="good">Confirmed</Tag>
    ) : (
      <Button look="main" disabled={!canWorkOn(me, chat) || action.isPending} onClick={() => action.mutate({ type: "confirm_order", conversationId: chat.id })}>
        Confirm order
      </Button>
    );
  return (
    <div className="flex flex-wrap gap-2 @min-[860px]:flex-col">
      {booking && (
        <Slip icon={<CalendarCheck size={17} aria-hidden />} title={booking.kind === "call" ? "Phone call" : capitalise(shop.visitName ?? "visit")}>
          {booking.when}
        </Slip>
      )}
      {order && (
        <Slip icon={<ShoppingBag size={17} aria-hidden />} title={`${order.quantity} ${order.product}, ${money(order.total)}`} isAlert={order.status === "draft"} action={confirm}>
          Order {order.number}, {order.delivery}
        </Slip>
      )}
    </div>
  );
}

const capitalise = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

function Slip({ icon, title, isAlert, action, children }: { icon: ReactNode; title: string; isAlert?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={`arrive flex items-center gap-2.5 rounded-xl border py-2 pl-3 pr-2.5 @min-[860px]:flex-wrap @min-[860px]:p-3.5 ${isAlert ? "border-alert-line bg-alert-soft text-alert-ink" : "border-line"}`}>
      {icon}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className={`text-[13px] ${isAlert ? "" : "text-muted"}`}>{children}</p>
      </div>
      {action}
    </div>
  );
}
