import type { Stage } from "@/domain/types";

/** A ring that fills up on the way to a sale. The name of the stage always stands next to it. */
const FILL: Record<Stage, number> = { new: 0, contacted: 0.33, qualified: 0.67, won: 1, lost: 0 };
const ROUND = 2 * Math.PI * 4;

export function StageDot({ stage, size = 14 }: { stage: Stage; size?: number }) {
  const color = stage === "won" ? "var(--good)" : stage === "lost" ? "var(--muted)" : "var(--ink)";
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0" fill="none" stroke={color}>
      <circle cx="8" cy="8" r="6.500" strokeWidth="1.500" />
      {stage === "lost" ? (
        <path d="M5.500 8h5" strokeWidth="1.700" strokeLinecap="round" />
      ) : (
        <circle cx="8" cy="8" r="2" strokeWidth="4" pathLength={ROUND} strokeDasharray={`${ROUND * FILL[stage]} ${ROUND}`} transform="rotate(-90 8 8)" />
      )}
    </svg>
  );
}
