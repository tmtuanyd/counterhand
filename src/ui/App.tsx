"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { SCRIPTS } from "@/agent/scripts";
import type { Role } from "@/domain/types";
import type { DeskView } from "@/server/views";
import { api } from "./api";
import { Dock } from "./demo/Dock";
import { Desk } from "./desk/Desk";
import { AccountMenu } from "./shell/AccountMenu";
import { Shell, type Side } from "./shell/Shell";
import { ShopProvider } from "./ShopContext";
import { ToastProvider } from "./Toast";
import { useChange, useDesk, type RealtimeConfig } from "./useDesk";
import { toHref, useRoute, type Route } from "./useRoute";

export interface Me {
  id: string;
  name: string;
  role: Role;
  isDemo: boolean;
}

interface Props {
  me: Me;
  initial: DeskView;
  initialChatId: string | null;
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
function RealShop({ me, initial, initialChatId, realtime }: Props) {
  const { route, go } = useRoute();
  const desk = useDesk({ chatId: route.chatId, scriptId: "" }, { desk: initial, chatId: initialChatId }, realtime);
  return (
    <ShopProvider shop={desk.shop}>
      <Shell route={route} go={go} desk={desk} account={<AccountMenu me={me} />}>
        <Desk me={me} desk={desk} route={route} go={go} isReading={route.chatId !== null} onBack={() => go({ filter: route.filter })} />
      </Shell>
    </ShopProvider>
  );
}

/** The demo puts a customer's phone next to the team's desk, so one visitor can play both. */
function Demo({ me: signedIn, initial, initialChatId, realtime }: Props) {
  const { route, go: open } = useRoute();
  const [scriptId, setScriptId] = useState(SCRIPTS[0]?.id ?? "");
  const [side, setSide] = useState<Side>(toHref(route) === "/" ? "phone" : "desk");
  // On a small screen the desk opens the chat on the phone after a message from it, until the visitor goes elsewhere.
  const [isFollowing, setIsFollowing] = useState(false);
  const [personId, setPersonId] = useState(signedIn.id);
  const desk = useDesk({ chatId: route.chatId, scriptId }, { desk: initial, chatId: initialChatId }, realtime);
  const person = desk.people.find(({ id }) => id === personId);
  const me: Me = person ? { ...person, isDemo: true } : signedIn;
  const switchPerson = useChange((id: string) => api.demo({ type: "switch_person", personId: id }));

  const go = (next: Partial<Route>) => {
    setIsFollowing(false);
    open(next);
  };
  const follow = () => {
    if (route.chatId) open({ view: route.view });
    setIsFollowing(true);
  };
  const showOnDesk = () => {
    open({});
    setIsFollowing(true);
    setSide("desk");
  };
  const pickCustomer = (id: string) => {
    setScriptId(id);
    follow();
  };

  return (
    <ShopProvider shop={desk.shop}>
      <Shell
        route={route}
        go={go}
        desk={desk}
        side={side}
        onSide={setSide}
        dock={<Dock desk={desk} scriptId={scriptId} onPick={pickCustomer} onWrite={follow} onShowDesk={showOnDesk} />}
        account={
          <AccountMenu
            me={me}
            people={desk.people}
            onSwitch={(id) => {
              setPersonId(id);
              switchPerson.mutate(id);
            }}
          />
        }
      >
        <Desk
          me={me}
          desk={desk}
          route={route}
          go={go}
          isReading={route.chatId !== null || (isFollowing && desk.open !== null)}
          onBack={() => go({ filter: route.filter })}
          onPickCustomer={(id) => {
            pickCustomer(id);
            setSide("phone");
          }}
        />
      </Shell>
    </ShopProvider>
  );
}
