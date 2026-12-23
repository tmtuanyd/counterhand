import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";

const LOOKS = {
  main: "bg-action text-on-action hover:opacity-88",
  quiet: "border border-line bg-raised text-ink shadow-card hover:bg-hover",
  bare: "text-muted hover:bg-hover hover:text-ink",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: keyof typeof LOOKS;
}

const shape = (look: keyof typeof LOOKS, className: string) =>
  `inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-3 font-medium transition active:translate-y-px disabled:pointer-events-none disabled:opacity-45 ${LOOKS[look]} ${className}`;

export function Button({ look = "quiet", className = "", ...props }: Props) {
  return <button type="button" className={shape(look, className)} {...props} />;
}

/** Looks like a button, but leaves the page. */
export function ButtonLink({ look = "quiet", className = "", ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { look?: keyof typeof LOOKS }) {
  return <a className={shape(look, className)} {...props} />;
}
