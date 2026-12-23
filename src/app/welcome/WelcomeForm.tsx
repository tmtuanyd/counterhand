"use client";

import { AccountForm } from "@/ui/AccountForm";
import { api } from "@/ui/api";

export function WelcomeForm({ type, token }: { type: string; token: string }) {
  return <AccountForm title="Choose a password" text="With it and your email address you can sign in from now on." button="Save and open the inbox" isNewPassword onSubmit={({ password }) => api.welcome({ type, token, password })} />;
}
