"use client";

import { AccountForm } from "@/ui/AccountForm";
import { api } from "@/ui/api";

export function SignInForm() {
  return (
    <AccountForm title="Sign in" text="Open your shop's inbox." button="Sign in" asksEmail onSubmit={({ email, password }) => api.signIn(email, password)}>
      <p className="text-sm text-muted">Lost your password? Ask your admin for a new sign-in link.</p>
    </AccountForm>
  );
}
