import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppError } from "@/server/errors";
import { listChoices, LOGIN_COOKIE, readTicket } from "@/server/login";
import { currentMember } from "@/server/session";
import { ChooseForm } from "./ChooseForm";
import { NotConnected } from "./NotConnected";

export const metadata: Metadata = { title: "Connect an account", robots: "noindex" };

/** Between Facebook and the inbox: a choice when several accounts were shared, or what went wrong. */
export default async function Page() {
  const member = await currentMember().catch(() => null);
  const step = member && readTicket(member, (await cookies()).get(LOGIN_COOKIE)?.value);
  if (step?.type === "failed") return <NotConnected kind={step.kind} reason={step.reason} />;
  if (step?.type !== "choosing") return <NotConnected reason="This sign-in has ended. Start again under Connections." />;
  const choices = await listChoices(step).catch((error: unknown) => {
    if (error instanceof AppError) return error.message;
    throw error;
  });
  if (typeof choices === "string") return <NotConnected kind={step.kind} reason={choices} />;
  return <ChooseForm kind={step.kind} choices={choices.map(({ id, name }) => ({ id, name }))} />;
}
