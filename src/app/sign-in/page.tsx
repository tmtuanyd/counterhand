import type { Metadata } from "next";
import { env } from "@/server/env";
import { Notice } from "@/ui/Notice";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in to Counterhand" };

export default function Page() {
  if (!env.SUPABASE_URL) return <Notice title="No logins here">This copy runs as a demo, which everybody can open without an account.</Notice>;
  return <SignInForm />;
}
