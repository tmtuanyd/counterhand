import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { AppError } from "./errors";
import { logError } from "./log";

type Handler = (request: Request) => Promise<Response>;

/** Turns errors into answers: a clear message for the ones meant for people, a general one for the rest. */
export function route(handler: Handler): Handler {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      if (error instanceof AppError) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
      logError("request.failed", error, { path: new URL(request.url).pathname });
      return Response.json({ error: { code: "failed", message: "Something went wrong on our side. Please try again." } }, { status: 500 });
    }
  };
}

const MAX_BODY = 20_000;

export async function readBody<Schema extends z.ZodType>(request: Request, schema: Schema, maxLength = MAX_BODY): Promise<z.infer<Schema>> {
  // Browsers send this header with every request a page makes. Another site cannot use the visitor's cookie.
  const origin = request.headers.get("sec-fetch-site");
  if (origin && origin !== "same-origin") throw new AppError("not_allowed", "Requests from other sites are not accepted.");
  const text = await request.text();
  if (text.length > maxLength) throw new AppError("invalid", "The request is too large.");
  const parsed = schema.safeParse(parseJson(text));
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    throw new AppError("invalid", issue ? `${issue.path.join(".") || "Request"}: ${issue.message}` : "The request is not valid.");
  }
  return parsed.data;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function requireToken(request: Request, expected: string | undefined): void {
  const given = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const wanted = Buffer.from(expected ?? "");
  const isRight = wanted.length > 0 && given.length === wanted.length && timingSafeEqual(given, wanted);
  if (!isRight) throw new AppError("not_allowed", "The token is missing or wrong.");
}
