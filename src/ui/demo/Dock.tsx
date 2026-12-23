import { ArrowRight, FastForward, RotateCcw } from "lucide-react";
import { SCRIPTS } from "@/agent/scripts";
import { formatDay, formatTime } from "@/domain/time";
import type { DeskView } from "@/server/views";
import { api } from "../api";
import { Avatar } from "../kit/Avatar";
import { CHANNELS } from "../kit/Channel";
import { firstName } from "../names";
import { useChange } from "../useDesk";
import { Phone } from "./Phone";

interface Props {
  desk: DeskView;
  scriptId: string;
  onPick: (scriptId: string) => void;
  onWrite: () => void;
  /** Small screens show the phone or the desk, not both. */
  onShowDesk: () => void;
}

/** Everything that belongs to the demo and not to the product: whose phone this is, the phone, and the clock. */
export function Dock({ desk, scriptId, onPick, onWrite, onShowDesk }: Props) {
  const script = SCRIPTS.find(({ id }) => id === scriptId) ?? SCRIPTS[0];
  if (!script) return null;
  // While another customer's data is on its way, the last one stays in `desk`. Do not show it under the new name.
  const phone = desk.phone?.scriptId === script.id ? desk.phone : null;
  const model = phone?.runs.at(-1)?.model;
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[400px] flex-1 flex-col gap-3 px-4 pb-3 pt-1 lg:pb-4 lg:pt-4">
      <fieldset className="[--around:var(--shell)]">
        <legend className="sr-only">Play a customer</legend>
        <div className="grid grid-cols-4 gap-1">
          {SCRIPTS.map(({ id, channel, customer }) => (
            <label
              key={id}
              className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl pb-1.5 pt-2 text-xs font-medium text-shell-muted transition-colors hover:text-shell-ink has-checked:bg-shell-raised has-checked:text-shell-ink has-focus-visible:outline-2 has-focus-visible:outline-shell-ink"
            >
              <input type="radio" name="customer" value={id} checked={id === script.id} onChange={() => onPick(id)} className="sr-only" />
              <Avatar name={customer.name} channel={channel} size={34} />
              {firstName(customer.name)}
              <span className="sr-only"> on {CHANNELS[channel].name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Phone key={script.id} phone={phone} script={script} now={desk.now} onWrite={onWrite} />
      {phone?.conversationId && (
        <button type="button" onClick={onShowDesk} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-shell-raised font-medium lg:hidden">
          See this chat on the team&apos;s desk <ArrowRight size={16} aria-hidden />
        </button>
      )}
      <DemoClock now={desk.now} />
      <p className="text-center text-xs text-shell-muted">Invented shop and customers. {model ? `Answers recorded from ${model}.` : "Answers recorded from Claude."}</p>
    </div>
  );
}

function DemoClock({ now }: { now: string }) {
  const skip = useChange(api.skipClock);
  const startOver = useChange(() => api.demo({ type: "start_over" }));
  // A full page load, without the chat in the address: the old shop's chats are gone.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const reload = () => window.location.assign("/");
  const restart = () => startOver.mutate(undefined, { onSuccess: reload });
  const button = "inline-flex min-h-9 items-center gap-1.5 rounded-[9px] px-2.5 font-medium transition-colors hover:bg-shell-line disabled:opacity-50";
  return (
    <div className="flex items-center gap-1 rounded-xl bg-shell-raised p-1 pl-3 text-[13px]">
      <time dateTime={now} className="flex-1 whitespace-nowrap tabular-nums text-shell-muted">
        {formatDay(new Date(now))}, {formatTime(new Date(now))}
      </time>
      <button type="button" disabled={skip.isPending} onClick={() => skip.mutate("next_follow_up")} title="Move the demo clock to the next planned follow-up" className={button}>
        <FastForward size={15} aria-hidden /> Next follow-up
      </button>
      <button type="button" disabled={startOver.isPending} onClick={restart} aria-label="Start over" title="Start over with a fresh shop" className={button}>
        <RotateCcw size={15} aria-hidden />
      </button>
    </div>
  );
}
