import type { DeskView } from "@/server/views";
import type { Me } from "../App";
import type { Go, Route } from "../useRoute";
import { Catalogue } from "./Catalogue";
import { Connections } from "./Connections";
import { Inbox } from "./Inbox";
import { Pipeline } from "./Pipeline";
import { Stats } from "./Stats";

export interface DeskProps {
  me: Me;
  desk: DeskView;
  route: Route;
  go: Go;
}

export interface InboxProps extends DeskProps {
  /** Where there is room for the list or the chat, this decides which. */
  isReading: boolean;
  onBack: () => void;
  /** Demo only: puts another customer on the phone. */
  onPickCustomer?: (scriptId: string) => void;
}

export function Desk(props: InboxProps) {
  const { me, desk, route, go } = props;
  switch (route.view) {
    case "inbox":
      return <Inbox {...props} />;
    case "pipeline":
      return <Pipeline me={me} desk={desk} route={route} go={go} />;
    case "numbers":
      return <Stats revision={desk.revision} isDemo={me.isDemo} />;
    case "catalogue":
      return <Catalogue me={me} revision={desk.revision} />;
    case "connections":
      return <Connections me={me} desk={desk} />;
  }
}
