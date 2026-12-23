import type { Role, Stage } from "@/domain/types";

export const STAGE_NAMES: Record<Stage, string> = { new: "New", contacted: "Contacted", qualified: "Qualified", won: "Won", lost: "Lost" };
export const ROLE_NAMES: Record<Role, string> = { admin: "Admin", agent: "Agent" };

/** "Imogen" for "Imogen Hale", "Theo" for "theo.marsh". */
export function firstName(name: string): string {
  const first = name.split(/[ ._]/)[0] || name;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

export function initials(name: string): string {
  const [first = "?", ...rest] = name.split(/[ ._]+/).filter(Boolean);
  return `${first[0]}${rest.at(-1)?.[0] ?? ""}`.toUpperCase();
}
