import { after } from "next/server";
import { z } from "zod";
import { deliverNews } from "@/server/automation";
import { readBody, route } from "@/server/http";
import { currentMember } from "@/server/session";
import { writeAsCustomer } from "@/server/simulator";
import { handleWebhooks } from "@/server/webhooks";

export const maxDuration = 60;

/** `text: null` posts the customer's comment instead of a message. */
const schema = z.object({ script: z.string().max(40), text: z.string().trim().min(1).max(500).nullable() });

export const POST = route(async (request) => {
  const member = await currentMember();
  const { script, text } = await readBody(request, schema);
  await writeAsCustomer(member, script, text);
  after(async () => {
    await handleWebhooks(member.workspaceId);
    await deliverNews(member.workspaceId);
  });
  return new Response(null, { status: 202 });
});
