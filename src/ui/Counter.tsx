import { describeStep } from "@/agent/describe";
import { formatTime } from "@/domain/time";
import type { PhoneView, RunView } from "@/server/views";
import { useScrollToEnd } from "./useScrollToEnd";

interface Slip {
  id: string;
  title: string;
  detail: string;
  isStopped?: boolean;
  isAlert?: boolean;
}

/** One customer message and everything that followed from it. */
interface Ticket {
  id: string;
  at: string;
  slips: Slip[];
}

/** Shows how a message crosses from the customer to the team: the same stored steps the server worked through. */
export function Counter({ phone }: { phone: PhoneView | null }) {
  const tickets = phone ? toTickets(phone) : [];
  const list = useScrollToEnd<HTMLOListElement>(`${phone?.scriptId} ${tickets.reduce((sum, { slips }) => sum + slips.length, 0)}`);
  const latest = phone?.runs.at(-1);
  return (
    <div className="on-counter flex min-h-0 flex-1 flex-col bg-counter text-counter-ink">
      <header className="border-b border-counter-raised px-5 pb-4 pt-6">
        <h2 className="text-xl">Counter</h2>
        <p className="mt-1 text-sm text-counter-muted">What happens to a message between the customer and your team.</p>
      </header>
      <ol ref={list} tabIndex={0} aria-label="Steps" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
        {tickets.length === 0 && <li className="text-sm text-counter-muted">Send a message from the phone. Each step shows up here.</li>}
        {tickets.map(({ id, at, slips }) => (
          <li key={id}>
            <time dateTime={at} className="text-xs text-counter-muted">
              {formatTime(new Date(at))}
            </time>
            <ol className="mt-1.5 flex flex-col gap-1.5">
              {slips.map((slip) => (
                <li key={slip.id} className={`arrive rounded-lg border-l-[3px] bg-counter-raised px-3 py-2 text-sm ${slip.isAlert || slip.isStopped ? "border-alert" : "border-counter-muted"}`}>
                  <p className="font-medium">{slip.title}</p>
                  {slip.detail && <p className="break-words text-[13px] text-counter-muted">{slip.detail}</p>}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
      <p className="px-5 pb-5 pt-3 text-xs text-counter-muted">{describeModel(latest)}</p>
    </div>
  );
}

function describeModel(run: RunView | undefined): string {
  if (run?.mode === "live") return `Answered live by ${run.model}.`;
  if (run?.mode === "none") return "No model is connected to this demo, so free text goes to the team.";
  return `Suggested messages get answers recorded from ${run?.model ?? "Claude"}. The steps run again on this shop's data each time.`;
}

function toTickets({ webhooks, runs, messages }: PhoneView): Ticket[] {
  const tickets: Ticket[] = webhooks.map(({ id, summary, receivedAt }) => ({ id, at: receivedAt, slips: [{ id, title: summary, detail: "Signature checked, stored" }] }));
  const ticketAt = (time: string) => tickets.findLast(({ at }) => at <= time) ?? tickets[0];
  for (const { id, kind, createdAt } of messages) {
    if (kind === "private_reply") ticketAt(createdAt)?.slips.push({ id, title: "Comment rule matched", detail: "Public reply, and one private message" });
  }
  for (const run of runs) {
    const ticket = ticketAt(run.createdAt);
    if (!ticket) continue;
    run.steps.forEach((step, index) => ticket.slips.push({ id: `${run.id}-${index}`, ...describeStep(step), isStopped: step.outcome === "refused", isAlert: step.tool === "hand_over" }));
    if (run.outcome === "discarded") ticket.slips.push({ id: run.id, title: "Answer thrown away", detail: "The chat had moved on before it was sent" });
    if (run.outcome === "failed" || run.mode === "none") ticket.slips.push({ id: run.id, title: "Passed to the team", detail: "The assistant could not answer this", isAlert: true });
  }
  return tickets;
}
