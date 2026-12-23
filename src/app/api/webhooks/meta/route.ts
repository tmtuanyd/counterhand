import { after } from "next/server";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { deliverNews } from "@/server/automation";
import { acceptWebhook, handleWebhooks } from "@/server/webhooks";

/** Answering a chat happens after the response and can take most of a minute. */
export const maxDuration = 60;

/** Meta calls this once when the webhook address is entered in the app settings. */
export const GET = route(async (request) => {
  const query = new URL(request.url).searchParams;
  const isVerified = env.META_VERIFY_TOKEN !== undefined && query.get("hub.mode") === "subscribe" && query.get("hub.verify_token") === env.META_VERIFY_TOKEN;
  return isVerified ? new Response(query.get("hub.challenge") ?? "") : new Response("The verify token is wrong.", { status: 403 });
});

export const POST = route(async (request) => {
  const { accepted, workspaceIds } = await acceptWebhook(await request.text(), request.headers.get("x-hub-signature-256"));
  if (!accepted) return new Response("The signature is wrong.", { status: 401 });
  after(async () => {
    await Promise.all(
      workspaceIds.map(async (id) => {
        await handleWebhooks(id);
        await deliverNews(id);
      }),
    );
  });
  return new Response("OK");
});
