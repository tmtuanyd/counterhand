import { BookOpen, CalendarCheck, CalendarSearch, ChevronDown, Hand, Search, ShieldCheck, ShieldX, ShoppingBag, UserRoundPen, Wrench, type LucideIcon } from "lucide-react";
import { describeStep } from "@/agent/describe";
import type { RunStep } from "@/agent/types";
import type { RunView } from "@/server/views";
import { AssistantAvatar } from "../kit/Avatar";
import { useShop } from "../ShopContext";

const ICONS: Record<string, LucideIcon> = {
  search_products: Search,
  shop_info: BookOpen,
  free_slots: CalendarSearch,
  book_visit: CalendarCheck,
  save_lead: UserRoundPen,
  draft_order: ShoppingBag,
  hand_over: Hand,
  send_reply: ShieldCheck,
};

/** What the assistant did before it answered: the stored steps, live while they happen. The newest stays open. */
export function Trace({ run, isLatest }: { run: RunView; isLatest: boolean }) {
  const { steps } = run;
  const isRunning = run.outcome === "running" && isLatest;
  if (steps.length === 0) {
    const text = isRunning ? "The assistant is reading the chat…" : NO_STEPS[run.mode === "none" ? "none" : run.outcome];
    return text ? (
      <p className="arrive mb-2 flex items-center gap-2 self-end text-[13px] text-muted">
        <AssistantAvatar size={20} /> {text}
      </p>
    ) : null;
  }
  return (
    <details open={isLatest} className="arrive group mb-2 w-full max-w-[440px] self-end rounded-2xl border border-tide-line text-[13px] open:pb-2.5">
      <summary className="flex min-h-9 list-none items-center gap-2 rounded-2xl py-1.5 pl-2 pr-3 transition-colors hover:bg-tide-soft group-open:hover:bg-transparent [&::-webkit-details-marker]:hidden">
        <AssistantAvatar size={20} />
        <span className="flex-1 font-medium">{summaryOf(run, isRunning)}</span>
        <ChevronDown size={15} aria-hidden className="text-muted transition-transform group-open:rotate-180" />
      </summary>
      <ol className="px-2">
        {steps.map((step, index) => (
          <Step key={index} step={step} isLast={index === steps.length - 1 && !isRunning} />
        ))}
        {isRunning && (
          <li className="flex items-center gap-2.5 text-muted">
            <span aria-hidden className="flex w-5 justify-center">
              <span className="typing-dot size-1.5 rounded-full bg-tide" />
            </span>
            Working on it…
          </li>
        )}
      </ol>
    </details>
  );
}

const NO_STEPS: Partial<Record<RunView["outcome"] | "none", string>> = {
  none: "No model is connected here, so this went to the team.",
  failed: "The assistant could not answer this, so it went to the team.",
  discarded: "An answer was thrown away. The chat had moved on.",
};

function summaryOf({ steps, outcome }: RunView, isRunning: boolean): string {
  const count = `${steps.length} ${steps.length === 1 ? "step" : "steps"}`;
  if (isRunning) return "The assistant is on it";
  if (outcome === "handed_over") return `Handed to the team after ${count}`;
  if (outcome === "discarded") return "Answer thrown away, the chat had moved on";
  if (outcome === "failed") return `Stopped after ${count}, passed to the team`;
  return `${count} to this answer`;
}

function Step({ step, isLast }: { step: RunStep; isLast: boolean }) {
  const { title, detail } = describeStep(step, useShop().shop.currency);
  const isRefused = step.outcome === "refused";
  const Icon = isRefused ? ShieldX : (ICONS[step.tool] ?? Wrench);
  const needsTeam = isRefused || step.tool === "hand_over";
  return (
    <li className="arrive relative flex gap-2.5 pb-2 last:pb-0">
      {!isLast && <span aria-hidden className="absolute bottom-0 left-2.5 top-5 w-px bg-tide-line" />}
      <span aria-hidden className={`flex size-5 shrink-0 items-center justify-center ${needsTeam ? "text-alert-ink" : "text-tide"}`}>
        <Icon size={15} strokeWidth={2} />
      </span>
      <p className="min-w-0 break-words leading-5">
        <span className="font-medium">{title}</span>
        {detail && <span className="text-muted"> {detail}</span>}
      </p>
    </li>
  );
}
