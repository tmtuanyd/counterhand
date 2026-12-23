import { after } from "next/server";
import { z } from "zod";
import { deliverNews } from "@/server/automation";
import { act, actionSchema, answerAfterwards } from "@/server/desk";
import { hasDueWork, runDue } from "@/server/due";
import { AppError } from "@/server/errors";
import { readBody, route } from "@/server/http";
import { currentMember } from "@/server/session";
import { loadDesk, revisionOf } from "@/server/views";

export const maxDuration = 60;

/** An imported catalogue is the largest thing a browser sends. */
const MAX_IMPORT = 600_000;

const querySchema = z.object({ since: z.coerce.number().int().optional(), chat: z.uuid().optional(), phone: z.string().max(40).optional() });

/** The whole desk in one answer, or `null` when nothing has changed since the revision the browser has. */
export const GET = route(async (request) => {
  const member = await currentMember();
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) throw new AppError("invalid", "The address is not valid.");
  const { since, chat, phone } = query.data;
  // Demo shops are not on n8n's schedule, so an open browser keeps theirs moving.
  if (member.isDemo && (await hasDueWork(member.workspaceId))) after(() => runDue(member.workspaceId));
  if (since !== undefined && (await revisionOf(member.workspaceId)) === since) return Response.json(null);
  return Response.json(await loadDesk(member, { chatId: chat, scriptId: phone }));
});

export const POST = route(async (request) => {
  const member = await currentMember();
  const result = await act(member, await readBody(request, actionSchema, MAX_IMPORT));
  after(async () => {
    await answerAfterwards(member, result);
    await deliverNews(member.workspaceId);
  });
  return Response.json({ link: result.link ?? null, chatId: result.chatId ?? null });
});
