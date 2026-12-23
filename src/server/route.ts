import "server-only";
import { GraphError, type MetaCredentials } from "@/channels/graph";
import { GraphSender, simulatedSender, type Sender } from "@/channels/sender";
import type { Channel } from "@/domain/types";
import { env } from "./env";
import { seal, unseal } from "./vault";

/** How a message leaves: nowhere, with the shop's own Meta app, or with the one from the environment. */
export type Route = { transport: "simulated" } | { transport: "simulated" | "meta"; workspaceId: string; credentials: string | null };

export const SIMULATED: Route = { transport: "simulated" };

export type ShopCredentials = Required<MetaCredentials>;

const owner = (workspaceId: string) => `${workspaceId}:meta`;

export function sealCredentials(workspaceId: string, credentials: ShopCredentials): string {
  return seal(JSON.stringify(credentials), owner(workspaceId));
}

export function openCredentials(workspaceId: string, sealed: string): ShopCredentials {
  return JSON.parse(unseal(sealed, owner(workspaceId))) as ShopCredentials;
}

export function senderFor(route: Route, channel: Channel): Sender {
  if (route.transport === "simulated" || !("workspaceId" in route)) return simulatedSender;
  if (route.credentials) return new GraphSender(openCredentials(route.workspaceId, route.credentials));
  const token = channel === "whatsapp" ? env.WHATSAPP_ACCESS_TOKEN : env.META_PAGE_ACCESS_TOKEN;
  if (!token) throw new GraphError(`No access token is set for ${channel}.`);
  return new GraphSender({ token, appSecret: env.META_APP_SECRET });
}
