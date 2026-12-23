import { createHmac } from "node:crypto";

export const VERSION = "v27.0";
const API = `https://graph.facebook.com/${VERSION}`;
const TIMEOUT_MS = 10_000;

export interface MetaCredentials {
  token: string;
  /** Proves with every call that the token is used by the app it was made for. */
  appSecret?: string;
}

/** What Meta said no to, in words a person can read. */
export class GraphError extends Error {
  constructor(
    message: string,
    readonly isTimeout = false,
  ) {
    super(message);
  }
}

/** One call to Meta's Graph API. Never repeated here: after a timeout nobody knows whether Meta acted on it. */
export async function callGraph(path: string, credentials: MetaCredentials | null, body?: unknown, request: typeof fetch = fetch): Promise<unknown> {
  const url = new URL(`${API}/${path}`);
  if (credentials?.appSecret) url.searchParams.set("appsecret_proof", createHmac("sha256", credentials.appSecret).update(credentials.token).digest("hex"));
  const response = await request(url.href, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(credentials && { authorization: `Bearer ${credentials.token}` }), ...(body !== undefined && { "content-type": "application/json" }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((error: unknown) => {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    throw new GraphError(isTimeout ? "Meta did not answer in time." : "Meta could not be reached.", isTimeout);
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new GraphError(readError(answer) ?? `Meta answered with status ${response.status}.`);
  return answer;
}

function readError(answer: unknown): string | null {
  if (!answer || typeof answer !== "object") return null;
  const { error } = answer as { error?: { message?: string } };
  return error?.message ?? null;
}
