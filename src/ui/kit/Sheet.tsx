import type { ReactNode } from "react";

/** A small page of its own, on the same dark shell as the desk. */
export function Sheet({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-shell p-4">
      <div className="w-full max-w-[420px] rounded-[20px] bg-sheet p-7 text-ink shadow-lift sm:p-9">{children}</div>
    </main>
  );
}
