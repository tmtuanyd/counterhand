import { z } from "zod";
import { readBody, route } from "@/server/http";
import { currentMember, resetDemo, switchPerson } from "@/server/session";

const schema = z.discriminatedUnion("type", [z.object({ type: z.literal("switch_person"), personId: z.uuid() }), z.object({ type: z.literal("start_over") })]);

/** What only a demo visitor can do: play another person of the team, or throw the shop away and begin again. */
export const POST = route(async (request) => {
  const member = await currentMember();
  const action = await readBody(request, schema);
  if (action.type === "switch_person") await switchPerson(member, action.personId);
  else await resetDemo(member);
  return new Response(null, { status: 204 });
});
