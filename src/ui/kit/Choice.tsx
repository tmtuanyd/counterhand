import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

export interface Option<Value extends string> {
  value: Value;
  label: string;
  mark?: ReactNode;
  isDisabled?: boolean;
}

interface Props<Value extends string> {
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange?: (value: Value) => void;
  isDisabled?: boolean;
  /** For forms that read their fields on submit. */
  name?: string;
  className?: string;
}

/** A menu to pick one of a few values. Arrow keys, typing the first letters and Escape work as in a native one. */
export function Choice<Value extends string>({ label, value, options, onChange, isDisabled, name, className = "" }: Props<Value>) {
  const control = onChange ? { value, onValueChange: (next: Value | null | undefined) => void (next != null && next !== value && onChange(next)) } : { defaultValue: value };
  return (
    <Select.Root items={options} disabled={isDisabled} name={name} modal={false} {...control}>
      <Select.Trigger
        aria-label={label}
        className={`inline-flex min-h-9 min-w-0 items-center gap-2 rounded-[9px] border border-line bg-raised pl-2.5 pr-2 text-left font-medium shadow-card transition hover:bg-hover data-disabled:pointer-events-none data-disabled:opacity-60 data-popup-open:bg-hover ${className}`}
      >
        <Select.Value className="flex min-w-0 flex-1 items-center gap-2 truncate">{(picked: Value) => <Label option={options.find((option) => option.value === picked)} />}</Select.Value>
        <Select.Icon className="text-muted">
          <ChevronDown size={15} aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50 outline-none">
          <Select.Popup className={POPUP}>
            <Select.List className="max-h-72 overflow-y-auto">
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} disabled={option.isDisabled} className={ITEM}>
                  <Label option={option} />
                  <Select.ItemIndicator className="ml-auto pl-3">
                    <Check size={15} aria-hidden />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

function Label<Value extends string>({ option }: { option: Option<Value> | undefined }) {
  return (
    <>
      {option?.mark}
      <span className="truncate">{option?.label}</span>
    </>
  );
}

/** Shared by every menu in the app. */
export const POPUP =
  "min-w-[max(var(--anchor-width),11rem)] origin-(--transform-origin) rounded-xl border border-line bg-raised p-1 text-ink shadow-lift outline-none transition duration-150 ease-out-soft data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0";
export const ITEM = "flex min-h-9 cursor-default select-none items-center gap-2 rounded-lg px-2.5 outline-none data-disabled:opacity-50 data-highlighted:bg-hover";
