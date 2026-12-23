import { Menu } from "@base-ui/react/menu";
import { Check, LogOut, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { THEME_COOKIE, THEMES, toTheme, type Theme } from "@/theme";
import type { DeskView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { Avatar } from "../kit/Avatar";
import { ITEM, POPUP } from "../kit/Choice";
import { ROLE_NAMES } from "../names";
import { useChange } from "../useDesk";

interface Props {
  me: Me;
  /** Demo only: one visitor plays the whole team. */
  people?: DeskView["people"];
  onSwitch?: (personId: string) => void;
}

export function AccountMenu({ me, people, onSwitch }: Props) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="rounded-full p-1 ring-shell-line transition-shadow hover:ring-2 data-popup-open:ring-2">
        <Avatar name={me.name} size={36} />
        <span className="sr-only">{`${onSwitch ? "Work as" : "Account"}: ${me.name}`}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="start" sideOffset={8} collisionPadding={10} className="z-50 outline-none">
          <Menu.Popup className={`${POPUP} w-60`}>
            {onSwitch && people ? (
              <Menu.RadioGroup value={me.id} onValueChange={(id: string) => onSwitch(id)}>
                <Title>Work as</Title>
                {people.map(({ id, name, role }) => (
                  <Menu.RadioItem key={id} value={id} closeOnClick className={ITEM}>
                    <Avatar name={name} size={26} />
                    <span className="flex-1">{name}</span>
                    <span className="text-xs text-muted">{ROLE_NAMES[role]}</span>
                    <Tick />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            ) : (
              <p className="px-2.5 py-2">
                <span className="block font-medium">{me.name}</span>
                <span className="text-muted">{ROLE_NAMES[me.role]}</span>
              </p>
            )}
            <Menu.Separator className="my-1 h-px bg-line" />
            <ThemeChoice />
            {!me.isDemo && <SignOut />}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <Menu.GroupLabel className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{children}</Menu.GroupLabel>;
}

function Tick() {
  return (
    <Menu.RadioItemIndicator>
      <Check size={15} aria-hidden />
    </Menu.RadioItemIndicator>
  );
}

const LOOKS: Record<Theme, { label: string; icon: LucideIcon }> = {
  system: { label: "Like this device", icon: Monitor },
  light: { label: "Light", icon: Sun },
  dark: { label: "Dark", icon: Moon },
};

function ThemeChoice() {
  const theme = useSyncExternalStore(watchTheme, readTheme, () => "system" as const);
  return (
    <Menu.RadioGroup value={theme} onValueChange={(next: Theme) => writeTheme(next)}>
      <Title>Colours</Title>
      {THEMES.map((id) => {
        const { label, icon: Icon } = LOOKS[id];
        return (
          <Menu.RadioItem key={id} value={id} className={ITEM}>
            <Icon size={16} aria-hidden className="text-muted" />
            <span className="flex-1">{label}</span>
            <Tick />
          </Menu.RadioItem>
        );
      })}
    </Menu.RadioGroup>
  );
}

const readTheme = () => toTheme(document.documentElement.dataset.theme);

function watchTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function writeTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}

function SignOut() {
  const signOut = useChange(() => api.signOut());
  // A full page load, so that nothing of this person's inbox stays in the browser's memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const leave = () => window.location.assign("/sign-in");
  return (
    <>
      <Menu.Separator className="my-1 h-px bg-line" />
      <Menu.Item onClick={() => signOut.mutate(undefined, { onSuccess: leave })} className={ITEM}>
        <LogOut size={16} aria-hidden className="text-muted" /> Sign out
      </Menu.Item>
    </>
  );
}
