import type { ReactNode } from "react";

/** The one place for orange: somebody on the team has to act. */
export function NeedsPerson({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-alert-soft px-2 py-0.5 text-xs font-medium text-alert-ink">
      <span aria-hidden className="size-1.5 rounded-full bg-alert" />
      {children}
    </span>
  );
}

const TONES = { good: "bg-good-soft text-good", plain: "bg-hover text-muted", alert: "bg-alert-soft text-alert-ink", tide: "bg-tide-soft text-tide-ink" };

export function Tag({ tone = "plain", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

/** Holds the place of content that is on its way. */
export function Skeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="loading h-16 rounded-xl bg-hover" style={{ animationDelay: `${index * 90}ms` }} />
      ))}
    </div>
  );
}
