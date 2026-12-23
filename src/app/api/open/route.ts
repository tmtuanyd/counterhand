import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { shopProfileSchema } from "@/domain/shop";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { readBody, route } from "@/server/http";
import { openShop } from "@/server/opening";

const { name, currency, timeZone } = shopProfileSchema.shape;
const schema = z.object({ code: z.string().max(200), shop: name, name, email: z.email(), currency, timeZone });

/** Opens a shop for whoever has the code. The answer leads to the page where they choose a password. */
export const POST = route(async (request) => {
  const { code, ...shop } = await readBody(request, schema);
  if (!env.SIGN_UP_CODE || !isSame(code, env.SIGN_UP_CODE)) throw new AppError("not_allowed", "This invitation is not valid any more. Ask for a new link.");
  return Response.json({ path: await openShop(shop) });
});

const isSame = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));
const hash = (value: string) => createHash("sha256").update(value).digest();
