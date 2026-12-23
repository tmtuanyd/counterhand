import type { Metadata } from "next";
import { env } from "@/server/env";
import { Notice } from "@/ui/Notice";
import { OpenForm } from "./OpenForm";

export const metadata: Metadata = { title: "Open a shop on Counterhand", referrer: "no-referrer", robots: "noindex" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { code } = await searchParams;
  if (!env.SIGN_UP_CODE || typeof code !== "string") return <Notice title="Shops open by invitation">Ask for an invitation link. You can look around in the demo without one.</Notice>;
  return <OpenForm code={code} />;
}
