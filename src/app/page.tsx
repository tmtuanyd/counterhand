import { z } from "zod";
import { SCRIPTS } from "@/agent/scripts";
import { env } from "@/server/env";
import { findMember } from "@/server/session";
import { loadDesk } from "@/server/views";
import { App } from "@/ui/App";
import { Start } from "@/ui/start/Start";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: Props) {
  // A link to one chat. Anything that is not an id is left out, and a chat of another shop is not found.
  const chatId = z.uuid().safeParse((await searchParams).chat).data ?? null;
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = env;
  const member = await findMember();
  if (!member) return <Start hasLogins={Boolean(url)} />;
  return (
    <App
      me={{ id: member.id, name: member.name, role: member.role, isDemo: member.isDemo }}
      initial={await loadDesk(member, { chatId: chatId ?? undefined, scriptId: SCRIPTS[0]?.id })}
      initialChatId={chatId}
      realtime={url && key ? { url, key, topic: `shop:${member.workspaceId}` } : null}
    />
  );
}
