import { z } from "zod";
import { readBody, route } from "@/server/http";
import { currentMember, resetDemo, startDemo, switchPerson } from "@/server/session";

const schema = z.discriminatedUnion("type", [z.object({ type: z.literal("start") }), z.object({ type: z.literal("switch_person"), personId: z.uuid() }), z.object({ type: z.literal("start_over") })]);

/** What only a demo visitor can do: open a shop, play another person of the team, or throw the shop away and begin again. */
export const POST = route(async (request) => {
  const action = await readBody(request, schema);
  if (action.type === "start") await startDemo();
  else if (action.type === "switch_person") await switchPerson(await currentMember(), action.personId);
  else await resetDemo(await currentMember());
  return new Response(null, { status: 204 });
});
