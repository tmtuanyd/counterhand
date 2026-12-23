import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  title: string;
  text?: string;
  onClose: () => void;
  children: ReactNode;
}

/** A form over the page: from the bottom on a phone, in the middle elsewhere. Focus, Escape and the way back are Base UI's. */
export function Dialog({ title, text, onClose, children }: Props) {
  return (
    <Base.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Base.Portal>
        <Base.Backdrop className="fixed inset-0 z-40 bg-black/45 transition-opacity duration-200 data-starting-style:opacity-0" />
        <Base.Popup className="fixed inset-x-0 bottom-0 z-40 flex max-h-[92dvh] flex-col rounded-t-[20px] bg-sheet text-ink shadow-lift outline-none transition duration-200 ease-out-soft data-starting-style:translate-y-4 data-starting-style:opacity-0 motion-reduce:transition-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(560px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[20px] sm:data-starting-style:-translate-y-[calc(50%-0.5rem)]">
          <header className="flex items-start gap-4 px-5 pb-3 pt-5 sm:px-6">
            <div className="min-w-0 flex-1">
              <Base.Title className="text-xl">{title}</Base.Title>
              {text && <Base.Description className="mt-1 text-muted">{text}</Base.Description>}
            </div>
            <Base.Close aria-label="Close" className="-mr-1.5 -mt-1 flex size-9 shrink-0 items-center justify-center rounded-[9px] text-muted transition-colors hover:bg-hover hover:text-ink">
              <X size={18} aria-hidden />
            </Base.Close>
          </header>
          {children}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
