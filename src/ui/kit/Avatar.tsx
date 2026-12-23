import { Sparkle } from "lucide-react";
import type { Channel } from "@/domain/types";
import { initials } from "../names";
import { CHANNELS, ChannelGlyph } from "./Channel";

/** Quiet tints, so that a list of people stays readable and colour keeps its meaning elsewhere. */
const TINTS = [
  "light-dark(#f3dfe6, #4b2c3a) light-dark(#6e2443, #f3c6d6)",
  "light-dark(#e6e2f5, #352f52) light-dark(#3f3482, #d2ccf6)",
  "light-dark(#f5e6cd, #473517) light-dark(#6b4708, #f2d7a5)",
  "light-dark(#dcebdc, #263f29) light-dark(#23562a, #bfe3c2)",
  "light-dark(#dde8f4, #25384d) light-dark(#214c77, #bcd8f3)",
  "light-dark(#efe0d8, #46301f) light-dark(#6d3a1c, #efcdb6)",
];

function tintOf(name: string): { background: string; color: string } {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  const [background = "", color = ""] = (TINTS[sum % TINTS.length] ?? "").split(/(?<=\)) /);
  return { background, color };
}

/** The name always stands next to the picture, so the picture itself says nothing to a screen reader. */
export function Avatar({ name, size = 36, channel }: { name: string; size?: number; channel?: Channel }) {
  return (
    <span aria-hidden className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span className="flex size-full select-none items-center justify-center rounded-full font-semibold" style={{ ...tintOf(name), fontSize: Math.max(9, size * 0.36) }}>
        {initials(name)}
      </span>
      {channel && (
        <span className="absolute flex items-center justify-center rounded-full ring-2 ring-(--around)" style={{ ...badge(size), background: CHANNELS[channel].color }}>
          <ChannelGlyph channel={channel} size={size * 0.25} color="#fff" isDecoration />
        </span>
      )}
    </span>
  );
}

/** Low and to the side, so that it leaves the initials alone. */
const badge = (size: number) => ({ width: size * 0.4, height: size * 0.4, right: size * -0.12, bottom: size * -0.08 });

export function AssistantAvatar({ size = 24 }: { size?: number }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center rounded-full bg-tide-soft text-tide" style={{ width: size, height: size }}>
      <Sparkle size={size * 0.56} fill="currentColor" strokeWidth={0} />
    </span>
  );
}
