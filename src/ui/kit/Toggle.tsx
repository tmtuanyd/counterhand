import { Switch } from "@base-ui/react/switch";

interface Props {
  label: string;
  isOn: boolean;
  isDisabled?: boolean;
  onChange: (isOn: boolean) => void;
  /** Longer name for screen readers, when the visible one repeats down a list. */
  fullLabel?: string;
}

export function Toggle({ label, fullLabel, isOn, isDisabled, onChange }: Props) {
  return (
    <label className={`inline-flex min-h-9 items-center gap-2.5 ${isDisabled ? "opacity-60" : "cursor-pointer"}`}>
      {label}
      <Switch.Root
        aria-label={fullLabel ?? label}
        checked={isOn}
        disabled={isDisabled}
        onCheckedChange={onChange}
        className="flex h-6 w-10 shrink-0 items-center rounded-full bg-muted p-[3px] transition-colors data-checked:bg-tide"
      >
        <Switch.Thumb className="size-[18px] rounded-full bg-sheet shadow-card transition-transform duration-200 ease-out-soft data-checked:translate-x-4" />
      </Switch.Root>
    </label>
  );
}
