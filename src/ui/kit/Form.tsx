import { useState, type FormEvent, type ReactNode } from "react";
import { CURRENCIES, type Currency } from "@/domain/money";
import { Button } from "./Button";
import { Choice } from "./Choice";

/** The look of every text field on the desk. 16 px on small screens, or iOS zooms in. */
export const FIELD = "min-h-10 w-full min-w-0 rounded-[9px] border border-line bg-raised px-3 text-base transition-colors placeholder:text-muted focus:border-muted disabled:opacity-60 lg:text-sm";
export const AREA = `${FIELD} resize-y py-2 leading-normal`;

export function Labelled({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-[13px] text-muted">{hint}</span>}
    </label>
  );
}

export function CurrencyChoice({ value, onChange }: { value: Currency; onChange: (currency: Currency) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden className="font-medium">
        Currency
      </span>
      <Choice<Currency> label="Currency" value={value} options={CURRENCIES.map((code) => ({ value: code, label: code }))} onChange={onChange} className="min-h-10" />
    </div>
  );
}

/** Suggestions for a time zone field. The browser filters them while somebody types. */
export function ZoneList({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {Intl.supportedValuesOf("timeZone").map((zone) => (
        <option key={zone} value={zone} />
      ))}
    </datalist>
  );
}

interface EditorProps {
  saveLabel?: string;
  /** False while there is nothing to save. */
  isReady?: boolean;
  onSave: (values: FormData) => void;
  onCancel: () => void;
  isBusy: boolean;
  problem?: string;
  /** Offered at the end of the form, and asked about once more. */
  remove?: { label: string; onRemove: () => void };
  children: ReactNode;
}

/** The body of a dialog: fields that scroll, with the buttons always in sight. */
export function Editor({ saveLabel = "Save", isReady = true, onSave, onCancel, isBusy, problem, remove, children }: EditorProps) {
  const [isSure, setIsSure] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(new FormData(event.currentTarget));
  };
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-2 sm:px-6">{children}</div>
      <footer className="flex flex-wrap items-center gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
        <p role="alert" className="w-full text-bad empty:hidden">
          {problem}
        </p>
        {remove && (
          <Button look="bare" disabled={isBusy} className={isSure ? "text-bad" : ""} onClick={() => (isSure ? remove.onRemove() : setIsSure(true))}>
            {isSure ? "Yes, remove it" : remove.label}
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" look="main" disabled={isBusy || !isReady}>
            {saveLabel}
          </Button>
        </div>
      </footer>
    </form>
  );
}
