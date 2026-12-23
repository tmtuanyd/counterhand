"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Headset, RotateCcw, Smartphone, StretchHorizontal } from "lucide-react";
import { useState } from "react";
import { SCRIPTS } from "@/agent/scripts";
import type { Role } from "@/domain/types";
import type { DeskView } from "@/server/views";
import { api } from "./api";
import { Counter } from "./Counter";
import { Desk } from "./desk/Desk";
import { Phone } from "./Phone";
import { ToastProvider } from "./Toast";
import { useChange, useDesk, type RealtimeConfig } from "./useDesk";

export interface Me {
  id: string;
  name: string;
  role: Role;
  isDemo: boolean;
}

interface Props {
  me: Me;
  initial: DeskView;
  realtime: RealtimeConfig | null;
}

export function App(props: Props) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 500 } } }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{props.me.isDemo ? <Demo {...props} /> : <RealShop {...props} />}</ToastProvider>
    </QueryClientProvider>
  );
}

/** A connected shop: only the team's side. The customers have their own phones. */
function RealShop({ me, initial, realtime }: Props) {
  const [chatId, setChatId] = useState<string | null>(null);
  const desk = useDesk({ chatId, scriptId: "" }, initial, realtime);
  return (
    <main className="flex h-dvh flex-col">
      <Desk me={me} desk={desk} onOpenChat={setChatId} />
    </main>
  );
}

const SIDES = [
  { id: "phone", label: "Customer", icon: Smartphone },
  { id: "counter", label: "Counter", icon: StretchHorizontal },
  { id: "desk", label: "Team", icon: Headset },
] as const;
type Side = (typeof SIDES)[number]["id"];

/** The demo shows three things next to each other: the customer's phone, what happens in between, and the team's desk. */
function Demo({ me: signedIn, initial, realtime }: Props) {
  const [scriptId, setScriptId] = useState(SCRIPTS[0]?.id ?? "");
  const [chatId, setChatId] = useState<string | null>(null);
  const [side, setSide] = useState<Side>("phone");
  const [personId, setPersonId] = useState(signedIn.id);
  const desk = useDesk({ chatId, scriptId }, initial, realtime);
  const person = desk.people.find(({ id }) => id === personId);
  const me: Me = person ? { ...person, isDemo: true } : signedIn;

  const switchPerson = useChange((id: string) => api.demo({ type: "switch_person", personId: id }));
  const startOver = useChange(() => api.demo({ type: "start_over" }));
  const restart = () => startOver.mutate(undefined, { onSuccess: () => window.location.reload() });
  const pickCustomer = (id: string) => {
    setScriptId(id);
    setChatId(null);
    setSide("phone");
  };
  const shown = (name: Side) => (side === name ? "flex" : "hidden");

  return (
    <div className="flex h-dvh flex-col">
      <div className="flex min-h-0 flex-1">
        <section aria-label="The customer's phone" className={`${shown("phone")} w-full flex-col lg:flex lg:w-[340px] lg:shrink-0`}>
          <Phone
            desk={desk}
            scriptId={scriptId}
            onPick={pickCustomer}
            onWrite={() => setChatId(null)}
          />
          <p className="flex items-center justify-between gap-2 px-5 pb-3 text-xs text-muted">
            Invented shop and customers.
            <button type="button" onClick={restart} disabled={startOver.isPending} className="inline-flex min-h-8 items-center gap-1 font-medium text-ink underline-offset-2 hover:underline">
              <RotateCcw size={13} aria-hidden /> Start over
            </button>
          </p>
        </section>
        <section aria-label="What happens in between" className={`${shown("counter")} w-full flex-col lg:flex lg:w-[264px] lg:shrink-0`}>
          <Counter phone={desk.phone} />
        </section>
        <main className={`${shown("desk")} min-w-0 flex-1 flex-col lg:flex`}>
          <Desk
            me={me}
            desk={desk}
            onOpenChat={setChatId}
            onPickCustomer={pickCustomer}
            onSwitchPerson={(id) => {
              setPersonId(id);
              switchPerson.mutate(id);
            }}
          />
        </main>
      </div>
      <nav aria-label="Sides" className="flex border-t border-line bg-paper lg:hidden">
        {SIDES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={side === id} onClick={() => setSide(id)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted aria-[current=true]:font-semibold aria-[current=true]:text-ink">
            <Icon size={19} aria-hidden />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
