import { after } from "next/server";
import { z } from "zod";
import { deliverNews } from "@/server/automation";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { verifyTokenFor } from "@/server/vault";
import { acceptShopWebhook, handleWebhooks } from "@/server/webhooks";

export const maxDuration = 60;

/** The webhook address of one shop with its own Meta app. */
function shopOf(request: Request): string {
  const id = z.uuid().safeParse(new URL(request.url).pathname.split("/").at(-1));
  if (!id.success) throw new AppError("not_found", "There is no such address.");
  return id.data;
}

export const GET = route(async (request) => {
  const query = new URL(request.url).searchParams;
  const isVerified = query.get("hub.mode") === "subscribe" && query.get("hub.verify_token") === verifyTokenFor(shopOf(request));
  return isVerified ? new Response(query.get("hub.challenge") ?? "") : new Response("The verify token is wrong.", { status: 403 });
});

export const POST = route(async (request) => {
  const shop = shopOf(request);
  const { accepted, workspaceIds } = await acceptShopWebhook(shop, await request.text(), request.headers.get("x-hub-signature-256"));
  if (!accepted) return new Response("The signature is wrong.", { status: 401 });
  after(async () => {
    if (workspaceIds.length === 0) return;
    await handleWebhooks(shop);
    await deliverNews(shop);
  });
  return new Response("OK");
});
