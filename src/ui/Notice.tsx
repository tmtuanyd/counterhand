"use client";

import type { ReactNode } from "react";

/** A page with one message, for when there is nothing else to show. */
export function Notice({ title, children, action }: { title: string; children: ReactNode; action?: { label: string; onClick: () => void } }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6">
      <h1 className="text-3xl">{title}</h1>
      <p className="text-muted">{children}</p>
      <p>
        {action ? (
          <button type="button" onClick={action.onClick} className="rounded-lg bg-action px-4 py-2 font-medium text-on-action">
            {action.label}
          </button>
        ) : (
          // A full load on purpose: it also starts a new session.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/" className="inline-block rounded-lg bg-action px-4 py-2 font-medium text-on-action">
            Open the inbox
          </a>
        )}
      </p>
    </main>
  );
}
