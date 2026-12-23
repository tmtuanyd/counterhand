import { Camera, MessageCircle, MessagesSquare, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Channel } from "@/domain/types";

export const CHANNELS: Record<Channel, { name: string; icon: LucideIcon; color: string }> = {
  whatsapp: { name: "WhatsApp", icon: MessageCircle, color: "var(--whatsapp)" },
  instagram: { name: "Instagram", icon: Camera, color: "var(--instagram)" },
  messenger: { name: "Messenger", icon: MessagesSquare, color: "var(--messenger)" },
};

export function ChannelIcon({ channel, size = 16 }: { channel: Channel; size?: number }) {
  const { icon: Icon, name, color } = CHANNELS[channel];
  return <Icon size={size} color={color} strokeWidth={2.2} aria-label={name} className="shrink-0" />;
}

const BUTTON = {
  main: "bg-action text-on-action hover:opacity-90",
  quiet: "border border-line bg-paper hover:bg-soft",
};

export function Button({ look = "quiet", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof BUTTON }) {
  return <button type="button" className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition disabled:opacity-50 ${BUTTON[look]} ${className}`} {...props} />;
}

/** The one place for orange: somebody on the team has to act. */
export function NeedsPerson({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-alert-soft px-1.5 py-0.5 text-xs font-medium text-alert-ink">
      <span aria-hidden className="size-2 rounded-full bg-alert" />
      {children}
    </span>
  );
}
