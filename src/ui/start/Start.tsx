"use client";

import Image from "next/image";
import { useState } from "react";
import { api } from "../api";
import { CHANNELS } from "../kit/Channel";
import desk from "./desk.webp";

const TO_TRY = [
  "Write as a customer on the phone, and watch the assistant answer and book a visit.",
  "Ask for a discount. Prices are checked before a reply goes out.",
  "Take over a chat, confirm an order or change the catalogue.",
];

/** What a first visit shows. Only the button makes a demo shop, so robots that read this page leave nothing behind. */
export function Start({ hasLogins }: { hasLogins: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const open = async () => {
    setIsBusy(true);
    setProblem(null);
    try {
      await api.demo({ type: "start" });
      // The same address again: it may name a view to open.
      window.location.reload();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      setIsBusy(false);
    }
  };
  return (
    <div className="flex min-h-dvh flex-col bg-shell text-shell-ink">
      <header className="mx-auto flex w-full max-w-[1320px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <p className="text-lg font-semibold">Counterhand</p>
        {hasLogins && (
          <a href="/sign-in" className="inline-flex min-h-11 items-center rounded-[9px] px-3 text-[15px] font-medium hover:bg-shell-raised">
            Sign in to your shop
          </a>
        )}
      </header>
      <main className="mx-auto grid w-full max-w-[1320px] flex-1 content-center items-center gap-10 px-5 pb-12 pt-4 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <div>
          <h1 className="max-w-[15ch] text-balance text-[38px] leading-[1.05] sm:text-[52px] lg:text-[42px] xl:text-[52px]">Every customer chat in one inbox</h1>
          <p className="mt-4 max-w-[46ch] text-pretty text-[17px] leading-relaxed text-shell-muted">
            {CHANNELS.whatsapp.name}, {CHANNELS.instagram.name} and {CHANNELS.messenger.name} arrive together. An AI assistant answers from the shop&apos;s own catalogue, and your team takes over when a person is needed.
          </p>
          <h2 className="mt-7 text-[15px] font-semibold">Try this in the demo</h2>
          <ul className="mt-2 max-w-[46ch] list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-shell-muted">
            {TO_TRY.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={open}
            disabled={isBusy}
            className="mt-7 inline-flex min-h-12 items-center rounded-[11px] bg-shell-ink px-6 text-base font-semibold text-[#231529] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-shell-ink active:translate-y-px disabled:opacity-60 max-sm:w-full max-sm:justify-center"
          >
            {isBusy ? "Opening the demo…" : "Open the demo"}
          </button>
          <p role="alert" className="mt-3 text-[15px] text-[#ff9a91] empty:hidden">
            {problem}
          </p>
          <p className="mt-3 text-sm text-shell-muted">No account needed. You get your own copy of an invented e-bike shop, kept for a day.</p>
        </div>
        <Image
          src={desk}
          alt="The inbox: a WhatsApp chat with each step the assistant took, next to the customer's phone."
          priority
          sizes="(min-width: 1320px) 740px, (min-width: 1024px) 56vw, 92vw"
          className="h-auto w-full rounded-2xl shadow-lift ring-1 ring-shell-line"
        />
      </main>
    </div>
  );
}
