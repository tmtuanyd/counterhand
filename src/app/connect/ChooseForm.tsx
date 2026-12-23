"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { LoginKind } from "@/channels/login";
import { api } from "@/ui/api";
import { Button, ButtonLink } from "@/ui/kit/Button";
import { Sheet } from "@/ui/kit/Sheet";

const TITLES: Record<LoginKind, string> = { whatsapp: "Which number?", page: "Which page?" };

export function ChooseForm({ kind, choices }: { kind: LoginKind; choices: { id: string; name: string }[] }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = String(new FormData(event.currentTarget).get("id"));
    setIsBusy(true);
    setProblem(null);
    try {
      await api.chooseAccount(id);
      router.push("/?view=connections");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      setIsBusy(false);
    }
  };
  return (
    <Sheet>
      <h1 className="text-[28px]">{TITLES[kind]}</h1>
      <p className="mt-1.5 text-[15px] text-muted">You shared several. A shop uses one, and the others stay as they are.</p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <fieldset className="max-h-80 overflow-y-auto rounded-2xl border border-line bg-raised">
          <legend className="sr-only">{TITLES[kind]}</legend>
          {choices.map(({ id, name }, index) => (
            <label key={id} className="flex min-h-12 cursor-pointer items-center gap-3 border-line px-4 py-3 not-first-of-type:border-t hover:bg-hover">
              <input type="radio" name="id" value={id} required defaultChecked={index === 0} className="size-4 shrink-0 accent-action" />
              <span className="min-w-0 break-words font-medium">{name}</span>
            </label>
          ))}
        </fieldset>
        <p role="alert" className="text-bad empty:hidden">
          {problem}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="main" disabled={isBusy} className="min-h-11 flex-1">
            {isBusy ? "Connecting…" : "Connect"}
          </Button>
          <ButtonLink look="bare" href="/?view=connections" className="min-h-11">
            Cancel
          </ButtonLink>
        </div>
      </form>
    </Sheet>
  );
}
