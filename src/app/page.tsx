import { z } from "zod";
import { SCRIPTS } from "@/agent/scripts";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { requireMember } from "@/server/session";
import { loadDesk } from "@/server/views";
import { App } from "@/ui/App";
import { Notice } from "@/ui/Notice";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: Props) {
  // A link to one chat. Anything that is not an id is left out, and a chat of another shop is not found.
  const chatId = z.uuid().safeParse((await searchParams).chat).data ?? null;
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
      initial={await loadDesk(member, { chatId: chatId ?? undefined, scriptId: SCRIPTS[0]?.id })}
      initialChatId={chatId}
      realtime={url && key ? { url, key, topic: `shop:${member.workspaceId}` } : null}
    />
  );
}
