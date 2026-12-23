"use client";

import type { ReactNode } from "react";
import { Sheet } from "./kit/Sheet";

/** A page with one message, for when there is nothing else to show. */
export function Notice({ title, children, action }: { title: string; children: ReactNode; action?: { label: string; onClick: () => void } }) {
  return (
    <Sheet>
      <h1 className="text-[28px]">{title}</h1>
      <p className="mt-2 text-[15px] text-muted">{children}</p>
      <p className="mt-5">
        {action ? (
          <button type="button" onClick={action.onClick} className="min-h-11 rounded-[9px] bg-action px-4 font-medium text-on-action hover:opacity-88">
            {action.label}
          </button>
        ) : (
          // A full load on purpose: it also starts a new session.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/" className="inline-flex min-h-11 items-center rounded-[9px] bg-action px-4 font-medium text-on-action hover:opacity-88">
            Open the inbox
          </a>
        )}
      </p>
    </Sheet>
  );
}
