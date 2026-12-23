import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "./Button";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [isCopied, setIsCopied] = useState(false);
  return (
    <Button onClick={() => void navigator.clipboard.writeText(text).then(() => setIsCopied(true))}>
      {isCopied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {isCopied ? "Copied" : label}
    </Button>
  );
}

/** A value to carry over to another program, exactly as it is. */
export function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-muted">{label}</p>
        <code className="block select-all break-all text-[13px] leading-snug">{value}</code>
      </div>
      <CopyButton text={value} />
    </div>
  );
}
