import { ChartNoAxesColumn, Inbox, LibraryBig, Plug, SquareKanban, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { DeskView } from "@/server/views";
import { needsPerson } from "../desk/chats";
import { onPlainClick, toHref, VIEWS, type Go, type Route, type View } from "../useRoute";

const LINKS: Record<View, { label: string; icon: LucideIcon }> = {
  inbox: { label: "Inbox", icon: Inbox },
  pipeline: { label: "Pipeline", icon: SquareKanban },
  numbers: { label: "Numbers", icon: ChartNoAxesColumn },
  catalogue: { label: "Catalogue", icon: LibraryBig },
  connections: { label: "Connections", icon: Plug },
};

export type Side = "phone" | "desk";
const SIDES: { id: Side; label: string }[] = [
  { id: "phone", label: "Customer" },
  { id: "desk", label: "Team" },
];

interface Props {
  route: Route;
  go: Go;
  desk: DeskView;
  account: ReactNode;
  children: ReactNode;
  /** Demo only: the customer's phone, next to the desk or, on a small screen, in its place. */
  dock?: ReactNode;
  side?: Side;
  onSide?: (side: Side) => void;
}

/** One grid for every size: a rail with the desk on it, or a bar at the top and the links at the bottom. */
export function Shell({ route, go, desk, account, children, dock, side = "desk", onSide }: Props) {
  const waiting = desk.chats.filter(needsPerson).length;
  const onPhoneSide = side === "phone";
  return (
    <div
      className={`on-shell grid h-dvh grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_auto] bg-shell pb-[env(safe-area-inset-bottom)] text-shell-ink lg:grid-rows-[auto_minmax(0,1fr)_auto] ${dock ? "lg:grid-cols-[84px_minmax(0,1fr)_344px]" : "lg:grid-cols-[84px_minmax(0,1fr)]"}`}
    >
      <a href="#desk" className="sr-only z-50 rounded-lg bg-sheet px-3 py-2 text-ink focus:not-sr-only focus:absolute focus:left-3 focus:top-3">
        Skip to the desk
      </a>
      <header className="contents">
        <div className="col-start-1 row-start-1 flex items-center gap-2.5 py-2.5 pl-4 lg:justify-center lg:pb-4 lg:pl-0 lg:pt-5">
          <Logo />
          <h1 translate="no" className={`text-base lg:sr-only ${dock ? "sr-only sm:not-sr-only" : ""}`}>
            Counterhand
          </h1>
        </div>
        {onSide && (
          <div role="group" aria-label="Sides" className="col-start-2 row-start-1 m-auto flex rounded-full bg-shell-raised p-1 lg:hidden">
            {SIDES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={side === id}
                onClick={() => onSide(id)}
                className="min-h-9 rounded-full px-4 font-medium text-shell-muted transition-colors aria-pressed:bg-shell-ink aria-pressed:text-shell"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="col-start-3 row-start-1 flex items-center pr-3 lg:col-start-1 lg:row-start-3 lg:justify-center lg:pb-4 lg:pr-0">{account}</div>
      </header>
      <nav
        aria-label="Desk"
        className={`${onPhoneSide ? "hidden" : "flex"} col-span-3 row-start-3 justify-around px-1 py-1 lg:col-span-1 lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:justify-start lg:gap-1 lg:px-2 lg:py-0`}
      >
        {VIEWS.map((view) => {
          const { label, icon: Icon } = LINKS[view];
          return (
            <a
              key={view}
              href={toHref({ view })}
              onClick={onPlainClick(() => go({ view }))}
              aria-current={route.view === view ? "page" : undefined}
              className="relative flex min-h-13 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-shell-muted transition-colors hover:text-shell-ink aria-[current=page]:bg-shell-raised aria-[current=page]:text-shell-ink lg:min-h-15 lg:flex-none"
            >
              <Icon size={20} strokeWidth={1.8} aria-hidden />
              {label}
              {view === "inbox" && waiting > 0 && (
                <span className="absolute left-1/2 top-1 ml-1.5 min-w-4.5 rounded-full bg-alert px-1 text-center text-[11px] font-bold leading-4.5 text-[#231529] ring-2 ring-shell">
                  {waiting}
                  <span className="sr-only"> need a person</span>
                </span>
              )}
            </a>
          );
        })}
      </nav>
      <main className="contents">
        <section
          id="desk"
          aria-label="The team's desk"
          tabIndex={-1}
          className={`${onPhoneSide ? "hidden" : "flex"} desk-sheet col-span-3 row-start-2 mx-1.5 min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl bg-sheet text-ink outline-none lg:col-span-1 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:my-2.5 lg:flex lg:rounded-[20px] ${dock ? "lg:mx-0" : "lg:ml-0 lg:mr-2.5"}`}
        >
          {children}
        </section>
        {dock && (
          <section
            aria-label="The customer's phone"
            className={`${onPhoneSide ? "flex" : "hidden"} col-span-3 row-span-2 row-start-2 min-h-0 flex-col lg:col-span-1 lg:col-start-3 lg:row-span-3 lg:row-start-1 lg:flex`}
          >
            {dock}
          </section>
        )}
      </main>
    </div>
  );
}

/** A counter bell: the shop's, and the one thing on it that calls a person. */
function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--shell-raised)" />
      <path d="M7 22h18" stroke="var(--shell-ink)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M9.500 18.500a6.500 6.500 0 0 1 13 0" fill="var(--shell-ink)" />
      <circle cx="16" cy="8.800" r="1.900" fill="var(--alert)" />
    </svg>
  );
}
