import { FastForward, LogOut } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { formatShopTime } from "@/domain/time";
import type { DeskView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { Button } from "../parts";
import { useChange } from "../useDesk";
import { Catalogue } from "./Catalogue";
import { Connections } from "./Connections";
import { Inbox } from "./Inbox";
import { Pipeline } from "./Pipeline";
import { Stats } from "./Stats";

const TABS = ["Inbox", "Pipeline", "Numbers", "Catalogue", "Connections"] as const;
type Tab = (typeof TABS)[number];

export interface DeskProps {
  me: Me;
  desk: DeskView;
  onOpenChat: (chatId: string | null) => void;
  /** Demo only: puts another customer on the phone. */
  onPickCustomer?: (scriptId: string) => void;
}

export function Desk(props: DeskProps & { onSwitchPerson?: (personId: string) => void }) {
  const { me, desk, onOpenChat, onPickCustomer, onSwitchPerson } = props;
  const [tab, setTab] = useState<Tab>("Inbox");
  const waiting = desk.chats.filter(({ handler, hasDraftOrder }) => handler === "waiting" || hasDraftOrder).length;

  const moveWithArrows = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] ?? "Inbox";
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-4 lg:px-6">
        <h1 className="text-2xl">Counterhand</h1>
        <div className="flex items-center gap-2 text-sm">
          {me.isDemo ? <DemoClock now={desk.now} /> : null}
          {onSwitchPerson ? (
            <select aria-label="Work as" value={me.id} onChange={(event) => onSwitchPerson(event.target.value)} className="min-h-9 rounded-lg border border-line bg-paper px-2 font-medium">
              {desk.people.map(({ id, name, role }) => (
                <option key={id} value={id}>
                  {name.split(" ")[0]} ({role})
                </option>
              ))}
            </select>
          ) : (
            <SignOut name={me.name} />
          )}
        </div>
      </header>
      <div role="tablist" aria-label="Desk" onKeyDown={moveWithArrows} className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-2 lg:px-5">
        {TABS.map((name) => (
          <button
            key={name}
            id={`tab-${name}`}
            type="button"
            role="tab"
            aria-selected={tab === name}
            aria-controls="desk-panel"
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            className="-mb-px flex min-h-11 shrink-0 items-center gap-1.5 border-b-[3px] border-transparent px-2 text-muted hover:text-ink aria-selected:border-ink aria-selected:font-semibold aria-selected:text-ink"
          >
            {name}
            {name === "Inbox" && waiting > 0 && (
              <span className="rounded-full bg-alert px-1.5 text-xs font-semibold leading-5 text-[#2b1d2e]">
                {waiting}
                <span className="sr-only"> need a person</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <div id="desk-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
        {tab === "Inbox" && <Inbox me={me} desk={desk} onOpenChat={onOpenChat} onPickCustomer={onPickCustomer} />}
        {tab === "Pipeline" && (
          <Pipeline
            me={me}
            desk={desk}
            onOpenChat={(id) => {
              onOpenChat(id);
              setTab("Inbox");
            }}
          />
        )}
        {tab === "Numbers" && <Stats revision={desk.revision} />}
        {tab === "Catalogue" && <Catalogue me={me} revision={desk.revision} />}
        {tab === "Connections" && <Connections me={me} desk={desk} />}
      </div>
    </div>
  );
}

function DemoClock({ now }: { now: string }) {
  const skip = useChange(api.skipClock);
  return (
    <div className="flex items-center gap-2">
      <time dateTime={now} className="hidden text-muted xl:inline">
        {formatShopTime(new Date(now))}
      </time>
      <Button disabled={skip.isPending} onClick={() => skip.mutate("next_follow_up")} title="Move the demo clock to the next planned follow-up">
        <FastForward size={15} aria-hidden /> Next follow-up
      </Button>
    </div>
  );
}

function SignOut({ name }: { name: string }) {
  const signOut = useChange(() => api.signOut());
  // A full page load, so that nothing of this person's inbox stays in the browser's memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const leave = () => window.location.assign("/sign-in");
  return (
    <button type="button" onClick={() => signOut.mutate(undefined, { onSuccess: leave })} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-paper px-3 font-medium">
      <LogOut size={15} aria-hidden /> Sign out {name.split(" ")[0]}
    </button>
  );
}
