import type { Metadata } from "next";
import { Notice } from "@/ui/Notice";
import { WelcomeForm } from "./WelcomeForm";

export const metadata: Metadata = { title: "Welcome to Counterhand", referrer: "no-referrer" };

/** Opening the link changes nothing. Chat apps fetch links for a preview, and that must not use it up. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { type, token } = await searchParams;
  if (typeof token !== "string" || typeof type !== "string") return <Notice title="This link is not complete">Copy the whole link from your admin&apos;s message.</Notice>;
  return <WelcomeForm type={type} token={token} />;
}
