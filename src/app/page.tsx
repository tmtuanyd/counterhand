import { SCRIPTS } from "@/agent/scripts";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { requireMember } from "@/server/session";
import { loadDesk } from "@/server/views";
import { App } from "@/ui/App";
import { Notice } from "@/ui/Notice";

export default async function Page() {
  // The one error a visitor can meet here: no room for another demo.
  const member = await requireMember().catch((error: unknown) => {
    if (error instanceof AppError) return error;
    throw error;
  });
  if (member instanceof AppError) return <Notice title="The demo is busy">{member.message}</Notice>;
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = env;
  return (
    <App
      me={{ id: member.id, name: member.name, role: member.role, isDemo: member.isDemo }}
      initial={await loadDesk(member, { scriptId: SCRIPTS[0]?.id })}
      realtime={url && key ? { url, key, topic: `shop:${member.workspaceId}` } : null}
    />
  );
}
