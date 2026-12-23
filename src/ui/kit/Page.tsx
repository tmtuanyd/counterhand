import type { ReactNode } from "react";

/** A scrolling page of the desk: title, one line of explanation, content. Its content reacts to the width of the page, not of the window. */
export function Page({ title, text, aside, children }: { title: string; text: string; aside?: ReactNode; children: ReactNode }) {
  return (
    // Focusable, so the keyboard can scroll it.
    <div tabIndex={0} role="region" aria-label={title} className="@container relative min-h-0 flex-1 overflow-y-auto -outline-offset-2">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pb-10 pt-6 @2xl:px-8 @2xl:pt-8">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div>
            <h1 className="text-[26px]">{title}</h1>
            <p className="mt-1.5 max-w-[64ch] text-[15px] text-muted">{text}</p>
          </div>
          {aside}
        </header>
        {children}
      </div>
    </div>
  );
}

/** A framed part of a page. */
export function Panel({ title, text, aside, children }: { title: string; text?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-raised p-4 @2xl:p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-base">{title}</h2>
        {aside}
      </header>
      {text && <p className="mt-1 max-w-[68ch] text-muted">{text}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
