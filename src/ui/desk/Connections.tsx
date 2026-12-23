import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { AUTOMATION_LABELS } from "@/domain/automation";
import { canChangeSettings } from "@/domain/permissions";
import { formatWhen } from "@/domain/time";
import { ROLES, type Role } from "@/domain/types";
import type { DeskView, ShopView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { Button, ChannelIcon, CHANNELS } from "../parts";
import { useAction } from "../useDesk";

export function Connections({ me, desk }: { me: Me; desk: DeskView }) {
  const { data, error } = useQuery({ queryKey: ["shop", desk.revision], queryFn: api.shop, placeholderData: keepPreviousData });
  if (error) return <p className="p-6 text-muted">{error.message}</p>;
  if (!data) return <p className="p-6 text-muted">Loading the connections</p>;
  const mayChange = canChangeSettings(me);
  const when = (at: string) => formatWhen(new Date(at), new Date(desk.now));
  return (
    <div tabIndex={0} role="region" aria-label="Connections" className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 py-5 lg:px-6">
      {!mayChange && <p className="text-muted">Only an admin can change these settings.</p>}
      <Channels accounts={data.accounts} mayChange={mayChange} />
      <CommentRule key={JSON.stringify(data.rule)} rule={data.rule} mayChange={mayChange} />
      <Block title="n8n" text={data.connections.n8n ? "Sends these to your workflows, and tries again until they arrive." : "No n8n is connected here. With one, these would go to your workflows: a message to the team, a row in a sheet, a reminder."}>
        <Log empty="Nothing yet. Bookings, orders and calls for a person show up here.">
          {data.news.map(({ id, type, customer, createdAt, deliveredAt, error: problem }) => (
            <Line key={id} time={when(createdAt)} status={deliveredAt ? "delivered" : (problem ?? "not sent")}>
              {AUTOMATION_LABELS[type]}: {customer}
            </Line>
          ))}
        </Log>
      </Block>
      <Block title="Webhooks from Meta" text="Every message and comment comes in here. In this demo the phone on the left builds and signs the same requests.">
        <Log empty="Nothing yet. Send a message from the phone.">
          {data.webhooks.map(({ id, channel, summary, receivedAt, error: problem }) => (
            <Line key={id} time={when(receivedAt)} status={problem ?? "handled"}>
              <ChannelIcon channel={channel} size={14} /> {summary}
            </Line>
          ))}
        </Log>
      </Block>
      <Team me={me} desk={desk} hasLogins={data.connections.supabase} />
    </div>
  );
}

function Block({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-xl">{title}</h2>
      <p className="mt-1 max-w-[62ch] text-sm text-muted">{text}</p>
      {children}
    </section>
  );
}

function Channels({ accounts, mayChange }: { accounts: ShopView["accounts"]; mayChange: boolean }) {
  const action = useAction();
  return (
    <Block title="Channels" text="Switch the assistant off on a channel, and every new message there goes to the team.">
      <ul className="mt-3 flex flex-col divide-y divide-line border-y border-line">
        {accounts.map(({ channel, name, transport, isAiEnabled }) => (
          <li key={channel} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
            <ChannelIcon channel={channel} size={18} />
            <span className="min-w-40 flex-1">
              <span className="font-medium">{CHANNELS[channel].name}</span> <span className="text-sm text-muted">{name}, {transport === "meta" ? "connected to Meta" : "simulated"}</span>
            </span>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" checked={isAiEnabled} disabled={!mayChange || action.isPending} onChange={({ target }) => action.mutate({ type: "set_ai", channel, isEnabled: target.checked })} className="size-4 accent-[var(--ink)]" />
              Assistant answers
            </label>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function CommentRule({ rule, mayChange }: { rule: ShopView["rule"]; mayChange: boolean }) {
  const [words, setWords] = useState(rule.keywords.join(", "));
  const [isEnabled, setIsEnabled] = useState(rule.isEnabled);
  const action = useAction();
  const save = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({ type: "set_comment_rule", keywords: words.split(",").map((word) => word.trim()).filter(Boolean), isEnabled });
  };
  return (
    <Block title="Comments" text="A comment with one of these words gets a short public reply and one private message with the price.">
      <form onSubmit={save} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <input aria-label="Words, separated by commas" required disabled={!mayChange} value={words} onChange={(event) => setWords(event.target.value)} className="min-h-10 min-w-60 flex-1 rounded-lg border border-line bg-paper px-3 text-base lg:text-sm" />
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" disabled={!mayChange} checked={isEnabled} onChange={({ target }) => setIsEnabled(target.checked)} className="size-4 accent-[var(--ink)]" />
          Answer comments
        </label>
        <Button type="submit" disabled={!mayChange || action.isPending || (words === rule.keywords.join(", ") && isEnabled === rule.isEnabled)}>
          Save rule
        </Button>
      </form>
    </Block>
  );
}

function Log({ empty, children }: { empty: string; children: ReactNode[] }) {
  if (children.length === 0) return <p className="mt-3 border-y border-line py-3 text-sm">{empty}</p>;
  return <ul className="mt-3 flex flex-col divide-y divide-line border-y border-line text-sm">{children}</ul>;
}

function Line({ time, status, children }: { time: string; status: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="w-20 shrink-0 text-muted">{time}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">{children}</span>
      <span className="text-right text-muted">{status}</span>
    </li>
  );
}

function Team({ me, desk, hasLogins }: { me: Me; desk: DeskView; hasLogins: boolean }) {
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const action = useAction();
  const mayInvite = canChangeSettings(me) && !me.isDemo && hasLogins;
  const show = (name: string) => ({ onSuccess: ({ link: path }: { link: string | null }) => path && setLink({ name, url: new URL(path, window.location.origin).href }) });
  const invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name"));
    action.mutate(
      { type: "add_person", name, email: String(values.get("email")), role: values.get("role") as Role },
      { onSuccess: (result) => (form.reset(), show(name).onSuccess(result)) },
    );
  };
  return (
    <Block title="Team" text={me.isDemo ? "In this demo you can play all three people, in the menu at the top. A real team signs in with email and password." : "Agents work on free chats and their own. Admins can open every chat and change settings."}>
      <ul className="mt-3 flex flex-col divide-y divide-line border-y border-line text-sm">
        {desk.people.map(({ id, name, role }) => (
          <li key={id} className="flex min-h-11 items-center gap-3 py-1.5">
            <span className="flex-1 font-medium">{name}</span>
            <span className="text-muted">{role}</span>
            {mayInvite && (
              <Button disabled={action.isPending} onClick={() => action.mutate({ type: "new_link", personId: id }, show(name))}>
                New sign-in link
              </Button>
            )}
          </li>
        ))}
      </ul>
      {link && (
        <p className="mt-3 rounded-lg bg-tint px-3 py-2 text-sm">
          Send this link to {link.name}. It works once. <code className="block select-all break-all">{link.url}</code>
        </p>
      )}
      {mayInvite && (
        <form onSubmit={invite} className="mt-3 flex flex-wrap items-end gap-2 text-sm">
          <Field name="name" label="Name" type="text" />
          <Field name="email" label="Email" type="email" />
          <label className="flex flex-col gap-1">
            Role
            <select name="role" defaultValue="agent" className="min-h-10 rounded-lg border border-line bg-paper px-2">
              {ROLES.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </label>
          <Button type="submit" look="main" disabled={action.isPending} className="min-h-10">
            Add person
          </Button>
        </form>
      )}
    </Block>
  );
}

function Field({ name, label, type }: { name: string; label: string; type: string }) {
  return (
    <label className="flex min-w-40 flex-1 flex-col gap-1">
      {label}
      <input name={name} type={type} required className="min-h-10 rounded-lg border border-line bg-paper px-3 text-base lg:text-sm" />
    </label>
  );
}
