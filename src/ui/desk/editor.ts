import type { DeskAction } from "@/server/desk";
import { useAction } from "../useDesk";

/** Saves, and closes the dialog once the server has agreed. What went wrong stays next to the fields. */
export function useEditor(onClose: () => void) {
  const action = useAction({ isShownInPlace: true });
  return { save: (change: DeskAction) => action.mutate(change, { onSuccess: onClose }), isBusy: action.isPending, problem: action.error?.message };
}

export const read = (values: FormData, name: string) => String(values.get(name) ?? "").trim();
