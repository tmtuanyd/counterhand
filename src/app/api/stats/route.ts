import { route } from "@/server/http";
import { currentMember } from "@/server/session";
import { loadStats } from "@/server/stats";

export const GET = route(async () => Response.json(await loadStats((await currentMember()).workspaceId)));
