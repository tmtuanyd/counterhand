import type { LeadFacts, Stage } from "./types";

/** What a salesperson needs before the first call. */
const REQUIRED: { key: keyof LeadFacts; label: string }[] = [
  { key: "use", label: "what the bike is for" },
  { key: "riderHeightCm", label: "rider height" },
  { key: "budget", label: "budget" },
];

export function missingFacts(facts: LeadFacts): string[] {
  return REQUIRED.filter(({ key }) => facts[key] === undefined).map(({ label }) => label);
}

export type LeadEvent = { type: "answered" } | { type: "facts"; facts: LeadFacts } | { type: "commitment" };

/** Automatic moves only go forward and never reach Won or Lost: closing a sale is a person's call. */
export function nextStage(current: Stage, event: LeadEvent): Stage {
  if (current === "won" || current === "lost" || current === "qualified") return current;
  if (event.type === "commitment") return "qualified";
  if (event.type === "facts" && missingFacts(event.facts).length === 0) return "qualified";
  return "contacted";
}
