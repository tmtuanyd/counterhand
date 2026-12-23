import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check } from "lucide-react";
import { api } from "../api";
import { useShop } from "../ShopContext";
import { onPlainClick, toHref, type Go, type View } from "../useRoute";
import { TryIt } from "./TryIt";

/** A new shop has no chats yet. This says what is missing before the first one, and leads there. */
export function Setup({ revision, testChatId, go }: { revision: number; testChatId?: string; go: Go }) {
  const { data } = useQuery({ queryKey: ["shop", revision], queryFn: api.shop });
  const { shop } = useShop();
  if (!data) return null;
  const steps: { title: string; text: string; view: View; isDone: boolean }[] = [
    { title: "Describe the shop", text: "What you sell, where you are, and how you want customers to be asked.", view: "catalogue", isDone: shop.about !== "" },
    { title: "Add your products", text: "With prices and whatever customers ask about.", view: "catalogue", isDone: data.products.length > 0 },
    { title: "Answer the common questions", text: "Delivery, returns, opening hours.", view: "catalogue", isDone: data.faqs.length > 0 },
    { title: "Connect Claude", text: "With a key of your own. It writes the answers.", view: "connections", isDone: data.connections.model !== "none" },
    { title: "Connect a channel", text: "WhatsApp, Instagram or Messenger.", view: "connections", isDone: data.accounts.length > 0 },
  ];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[540px] flex-col justify-center gap-6 p-6">
        <div>
          <h2 className="text-[28px] leading-[1.15]">Set up {shop.name}</h2>
          <p className="mt-3 text-[15px] text-muted">The assistant answers from what you write here, and from nothing else.</p>
        </div>
        <ol className="overflow-hidden rounded-2xl border border-line bg-raised">
          {steps.map(({ title, text, view, isDone }) => (
            <li key={title} className="border-line not-first:border-t">
              <a href={toHref({ view })} onClick={onPlainClick(() => go({ view }))} className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors -outline-offset-2 hover:bg-hover">
                <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-full ${isDone ? "bg-good-soft text-good" : "border border-line"}`}>
                  {isDone && <Check size={15} />}
                </span>
                <span className="flex-1">
                  <span className="block font-semibold">
                    {title}
                    {isDone && <span className="sr-only">, done</span>}
                  </span>
                  <span className="block text-muted">{text}</span>
                </span>
                <ArrowRight size={17} aria-hidden className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
              </a>
            </li>
          ))}
        </ol>
        <TryIt chatId={testChatId} go={go} />
      </div>
    </div>
  );
}
