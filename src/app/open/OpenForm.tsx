"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import type { Currency } from "@/domain/money";
import { api } from "@/ui/api";
import { Button } from "@/ui/kit/Button";
import { CurrencyChoice, FIELD, Labelled, ZoneList } from "@/ui/kit/Form";
import { Sheet } from "@/ui/kit/Sheet";

export function OpenForm({ code }: { code: string }) {
  const router = useRouter();
  const zones = useId();
  const [currency, setCurrency] = useState<Currency>("USD");
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const read = (name: string) => String(values.get(name) ?? "");
    setIsBusy(true);
    setProblem(null);
    try {
      const { path } = await api.open({ code, shop: read("shop"), name: read("name"), email: read("email"), currency, timeZone: read("timeZone") });
      router.push(path);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      setIsBusy(false);
    }
  };
  return (
    <Sheet>
      <h1 className="text-[28px]">Open your shop</h1>
      <p className="mt-1.5 text-[15px] text-muted">It starts empty. You add your products and answers next, and connect your channels when you are ready.</p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <Labelled label="Shop">
          <input name="shop" required maxLength={60} autoComplete="organization" className={FIELD} />
        </Labelled>
        <Labelled label="Your name">
          <input name="name" required maxLength={60} autoComplete="name" className={FIELD} />
        </Labelled>
        <Labelled label="Email" hint="You sign in with it.">
          <input name="email" type="email" required spellCheck={false} autoComplete="email" className={FIELD} />
        </Labelled>
        <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4">
          <CurrencyChoice value={currency} onChange={setCurrency} />
          <Labelled label="Time zone">
            <input name="timeZone" required list={zones} autoComplete="off" spellCheck={false} defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone} suppressHydrationWarning className={FIELD} />
            <ZoneList id={zones} />
          </Labelled>
        </div>
        <p role="alert" className="text-bad empty:hidden">
          {problem}
        </p>
        <Button type="submit" look="main" disabled={isBusy} className="min-h-11">
          Continue
        </Button>
      </form>
    </Sheet>
  );
}
