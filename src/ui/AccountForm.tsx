"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Sheet } from "./kit/Sheet";

interface Props {
  title: string;
  text: string;
  button: string;
  /** Throws an error with a readable message when it is refused. */
  onSubmit: (values: { email: string; password: string }) => Promise<unknown>;
  asksEmail?: boolean;
  isNewPassword?: boolean;
  children?: ReactNode;
}

export function AccountForm({ title, text, button, onSubmit, asksEmail, isNewPassword, children }: Props) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setIsBusy(true);
    setProblem(null);
    try {
      await onSubmit({ email: String(values.get("email") ?? ""), password: String(values.get("password")) });
      router.replace("/");
      router.refresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      setIsBusy(false);
    }
  };
  const field = "min-h-11 rounded-[9px] border border-line bg-raised px-3 text-base transition-colors focus:border-muted";
  return (
    <Sheet>
      <div>
        <h1 className="text-[28px]">{title}</h1>
        <p className="mt-1.5 text-[15px] text-muted">{text}</p>
      </div>
      <form onSubmit={submit} className="my-6 flex flex-col gap-4">
        {asksEmail && (
          <label className="flex flex-col gap-1.5 font-medium">
            Email
            <input name="email" type="email" required spellCheck={false} autoComplete="username" className={field} />
          </label>
        )}
        <label className="flex flex-col gap-1.5 font-medium">
          Password
          <input name="password" type="password" required minLength={isNewPassword ? 10 : 1} maxLength={72} autoComplete={isNewPassword ? "new-password" : "current-password"} className={field} />
        </label>
        {isNewPassword && <p className="text-sm text-muted">At least 10 characters.</p>}
        <p role="alert" className="text-bad empty:hidden">
          {problem}
        </p>
        <button type="submit" disabled={isBusy} className="min-h-11 rounded-[9px] bg-action font-medium text-on-action transition-opacity hover:opacity-88 disabled:opacity-50">
          {button}
        </button>
      </form>
      {children}
    </Sheet>
  );
}
