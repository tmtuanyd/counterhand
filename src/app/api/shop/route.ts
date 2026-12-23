import { route } from "@/server/http";
import { currentMember } from "@/server/session";
import { loadShop } from "@/server/views";

export const GET = route(async () => Response.json(await loadShop(await currentMember())));
