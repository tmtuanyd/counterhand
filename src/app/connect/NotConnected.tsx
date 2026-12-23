import type { LoginKind } from "@/channels/login";
import { ButtonLink } from "@/ui/kit/Button";
import { Sheet } from "@/ui/kit/Sheet";

export function NotConnected({ kind, reason }: { kind?: LoginKind; reason: string }) {
  return (
    <Sheet>
      <h1 className="text-[28px]">Nothing was connected</h1>
      <p className="mt-2 text-[15px] text-muted">{reason}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {kind && (
          <ButtonLink look="main" href={`/api/connect/start?kind=${kind}`} className="min-h-11">
            Try again
          </ButtonLink>
        )}
        <ButtonLink look={kind ? "quiet" : "main"} href="/?view=connections" className="min-h-11">
          Back to Connections
        </ButtonLink>
      </div>
    </Sheet>
  );
}
