import type { Handler, Role } from "./types";

export interface Actor {
  id: string;
  role: Role;
}

/** Agents work on free chats and their own. Admins can step into any chat and change the shop's settings. */
export function canWorkOn(actor: Actor, chat: { handler: Handler; assigneeId: string | null }): boolean {
  return actor.role === "admin" || chat.assigneeId === null || chat.assigneeId === actor.id;
}

export function canChangeSettings(actor: Actor): boolean {
  return actor.role === "admin";
}
