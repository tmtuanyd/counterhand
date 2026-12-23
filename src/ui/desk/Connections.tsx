import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, CircleAlert } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { AUTOMATION_LABELS } from "@/domain/automation";
import { canChangeSettings } from "@/domain/permissions";
import { CHANNELS as CHANNEL_IDS, ROLES, type Channel, type Role } from "@/domain/types";
import type { DeskView, ShopView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { Avatar } from "../kit/Avatar";
import { Button, ButtonLink } from "../kit/Button";
import { ChannelGlyph, CHANNELS } from "../kit/Channel";
import { Choice } from "../kit/Choice";
import { CopyButton } from "../kit/Copy";
import { FIELD } from "../kit/Form";
import { Page, Panel } from "../kit/Page";
import { Skeleton, Tag } from "../kit/Status";
import { Toggle } from "../kit/Toggle";
import { ROLE_NAMES } from "../names";
import { useShop } from "../ShopContext";
import { useAction } from "../useDesk";
import { PageForm, Secret, WhatsAppForm } from "./ConnectForms";

export function Connections({ me, desk }: { me: Me; desk: DeskView }) {
  const { data, error } = useQuery({ queryKey: ["shop", desk.revision], queryFn: api.shop, placeholderData: keepPreviousData });
  const text = canChangeSettings(me) ? "Where messages come in, what is answered automatically, and who hears about it." : "Only an admin can change these settings.";
  return (
    <Page title="Connections" text={text}>
      {error ? <p role="alert">{error.message}</p> : data ? <Content me={me} desk={desk} shop={data} /> : <Skeleton label="Loading the connections…" />}
    </Page>
  );
}

function Content({ me, desk, shop }: { me: Me; desk: DeskView; shop: ShopView }) {
  const mayChange = canChangeSettings(me);
  const { when: whenShown } = useShop();
  const when = (at: string) => whenShown(at, desk.now);
  return (
    <>
      <Channels shop={shop} isDemo={me.isDemo} mayChange={mayChange} />
      {mayChange && shop.connections.model !== "recorded" && !me.isDemo && <Model model={shop.connections.model} canStore={shop.connections.webhook !== null} />}
      <CommentRule key={JSON.stringify(shop.rule)} rule={shop.rule} mayChange={mayChange} />
      <div className="grid gap-4 @3xl:grid-cols-2">
        <Panel
          title="News for n8n"
          text={shop.connections.n8n ? "Sent to your workflows, and tried again until they arrive." : "No n8n is connected here. With one, these would go to your workflows: a message to the team, a row in a sheet, a reminder."}
        >
          <Log empty="Nothing yet. Bookings, orders and calls for a person show up here.">
            {shop.news.map(({ id, type, customer, createdAt, deliveredAt, error: problem }) => (
              <Line key={id} time={when(createdAt)} status={deliveredAt ? "Delivered" : (problem ?? "Not sent")} isDone={deliveredAt !== null}>
                {AUTOMATION_LABELS[type]}: {customer}
              </Line>
            ))}
          </Log>
        </Panel>
        <Panel title="Webhooks from Meta" text={`Every message and comment comes in here, and its signature is checked.${me.isDemo ? " In this demo the phone builds and signs the same requests." : ""}`}>
          <Log empty={me.isDemo ? "Nothing yet. Send a message from the phone." : "Nothing yet."}>
            {shop.webhooks.map(({ id, channel, summary, receivedAt, error: problem }) => (
              <Line key={id} time={when(receivedAt)} status={problem ?? "Handled"} isDone={problem === null}>
                <ChannelGlyph channel={channel} size={14} /> <span className="truncate">{summary}</span>
              </Line>
            ))}
          </Log>
        </Panel>
      </div>
      <Team me={me} desk={desk} hasLogins={shop.connections.supabase} />
    </>
  );
}

function Channels({ shop, isDemo, mayChange }: { shop: ShopView; isDemo: boolean; mayChange: boolean }) {
  const [form, setForm] = useState<"whatsapp" | "page" | null>(null);
  const { webhook, login } = shop.connections;
  const missing = isDemo ? [] : CHANNEL_IDS.filter((channel) => !shop.accounts.some((account) => account.channel === channel));
  const kindOf = (channel: Channel) => (channel === "whatsapp" ? "whatsapp" : "page");
  const connect = (channel: Channel) => setForm(kindOf(channel));
  const loginHref = (channel: Channel) => `/api/connect/start?kind=${kindOf(channel)}`;
  return (
    <>
      <ul aria-label="Channels" className="grid gap-4 @2xl:grid-cols-3">
        {shop.accounts.map((account) => (
          <Connected key={account.channel} account={account} mayChange={mayChange} loginHref={account.isSharedApp ? loginHref(account.channel) : null} onReplace={webhook ? () => connect(account.channel) : null} />
        ))}
        {missing.map((channel) => (
          <ChannelCard key={channel} channel={channel} text="Not connected">
            {webhook && login[kindOf(channel)] ? (
              <>
                <ButtonLink look="main" href={loginHref(channel)} className="w-full" aria-label={`Continue with Facebook to connect ${CHANNELS[channel].name}`}>
                  Continue with Facebook
                </ButtonLink>
                <Button look="bare" onClick={() => connect(channel)} className="w-full" aria-label={`Use your own Meta app for ${CHANNELS[channel].name}`}>
                  Use your own Meta app
                </Button>
              </>
            ) : (
              <Button disabled={!webhook} onClick={() => connect(channel)} className="flex-1" aria-label={`Connect ${CHANNELS[channel].name}`}>
                Connect
              </Button>
            )}
          </ChannelCard>
        ))}
      </ul>
      {!isDemo && mayChange && !webhook && <p className="rounded-xl bg-alert-soft px-4 py-3 text-alert-ink">This copy of Counterhand cannot store keys yet. Whoever runs it has to set SECRETS_KEY.</p>}
      {webhook && form === "whatsapp" && <WhatsAppForm webhook={webhook} onClose={() => setForm(null)} />}
      {webhook && form === "page" && <PageForm webhook={webhook} onClose={() => setForm(null)} />}
    </>
  );
}

function ChannelCard({ channel, text, status, children }: { channel: Channel; text: string; status?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-line bg-raised p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: CHANNELS[channel].color }}>
          <ChannelGlyph channel={channel} size={20} color="#fff" isDecoration />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base">{CHANNELS[channel].name}</h2>
          <p className="truncate text-muted">{text}</p>
        </div>
        {status}
      </div>
      <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-2.5">{children}</div>
    </li>
  );
}

interface ConnectedProps {
  account: ShopView["accounts"][number];
  mayChange: boolean;
  /** Where to sign in to Facebook again, if that is how it was connected. */
  loginHref: string | null;
  onReplace: (() => void) | null;
}

function Connected({ account, mayChange, loginHref, onReplace }: ConnectedProps) {
  const { channel, name, transport, isAiEnabled } = account;
  const action = useAction();
  const [isSure, setIsSure] = useState(false);
  return (
    <ChannelCard channel={channel} text={name} status={transport === "meta" ? <Tag tone="good">Connected</Tag> : <Tag>Simulated</Tag>}>
      <div className="flex w-full *:flex-1 *:justify-between">
        <Toggle
          label="Assistant answers"
          fullLabel={`Assistant answers on ${CHANNELS[channel].name}`}
          isOn={isAiEnabled}
          isDisabled={!mayChange || action.isPending}
          onChange={(isEnabled) => action.mutate({ type: "set_ai", channel, isEnabled })}
        />
      </div>
      {onReplace && (
        <>
          {loginHref ? (
            <ButtonLink look="bare" href={loginHref} className="-ml-3">
              Sign in again
            </ButtonLink>
          ) : (
            <Button look="bare" onClick={onReplace} className="-ml-3">
              New token
            </Button>
          )}
          <Button look="bare" disabled={action.isPending} className={isSure ? "text-bad" : ""} onClick={() => (isSure ? action.mutate({ type: "disconnect", channel }) : setIsSure(true))}>
            {isSure ? "Yes, disconnect" : "Disconnect"}
          </Button>
        </>
      )}
    </ChannelCard>
  );
}

const MODEL_TEXT = {
  own: "Your own key is in use. Anthropic bills you for each answer.",
  shared: "Whoever runs this copy pays for the answers, up to a daily limit. With your own key there is no limit here.",
  none: "The assistant needs a key to think with. Until then, every chat goes to your team.",
};

/** The shop's own access to Claude. */
function Model({ model, canStore }: { model: keyof typeof MODEL_TEXT; canStore: boolean }) {
  const action = useAction({ isShownInPlace: true });
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    action.mutate({ type: "save_model_key", key: String(new FormData(form).get("key")) }, { onSuccess: () => form.reset() });
  };
  return (
    <Panel title="Claude" text={MODEL_TEXT[model]} aside={model === "own" && <Button disabled={action.isPending} onClick={() => action.mutate({ type: "remove_model_key" })}>Remove key</Button>}>
      {canStore && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <div className="min-w-52 flex-1">
            <Secret name="key" label={model === "own" ? "New API key" : "API key"} />
          </div>
          <Button type="submit" look="main" disabled={action.isPending} className="min-h-10">
            {action.isPending ? "Checking…" : "Save key"}
          </Button>
          <p className="w-full text-[13px] text-muted">
            Create one at{" "}
            <a href="https://platform.claude.com" target="_blank" rel="noreferrer" className="underline underline-offset-2">
              platform.claude.com
            </a>{" "}
            and set a monthly limit there. It is stored encrypted and never shown again.
          </p>
          <p role="alert" className="w-full text-bad empty:hidden">
            {action.error?.message}
          </p>
        </form>
      )}
    </Panel>
  );
}

function CommentRule({ rule, mayChange }: { rule: ShopView["rule"]; mayChange: boolean }) {
  const [words, setWords] = useState(rule.keywords.join(", "));
  const [isEnabled, setIsEnabled] = useState(rule.isEnabled);
  const action = useAction();
  const hasChanged = words !== rule.keywords.join(", ") || isEnabled !== rule.isEnabled;
  const save = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({ type: "set_comment_rule", keywords: words.split(",").map((word) => word.trim()).filter(Boolean), isEnabled });
  };
  return (
    <Panel title="Comments under posts" text="A comment with one of these words gets a short public reply and one private message with the price." aside={<Toggle label="Answer comments" isOn={isEnabled} isDisabled={!mayChange} onChange={setIsEnabled} />}>
      <form onSubmit={save} className="flex flex-wrap items-center gap-2">
        <input name="words" aria-label="Words, separated by commas" autoComplete="off" required disabled={!mayChange} value={words} onChange={(event) => setWords(event.target.value)} className={`${FIELD} min-w-52 flex-1`} />
        <Button type="submit" look={hasChanged ? "main" : "quiet"} disabled={!mayChange || action.isPending || !hasChanged} className="min-h-10">
          Save rule
        </Button>
      </form>
    </Panel>
  );
}

function Log({ empty, children }: { empty: string; children: ReactNode[] }) {
  if (children.length === 0) return <p className="rounded-xl bg-wash px-4 py-5 text-center text-muted">{empty}</p>;
  return <ul className="flex flex-col divide-y divide-line">{children}</ul>;
}

function Line({ time, status, isDone, children }: { time: string; status: string; isDone: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <span className="shrink-0 text-xs text-muted">{time}</span>
      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted">
        {isDone ? <Check size={14} aria-hidden className="text-good" /> : <CircleAlert size={14} aria-hidden />}
        {status}
      </span>
    </li>
  );
}

const TEAM_TEXT = {
  demo: "In this demo you can play all three people: open the menu with your initials. A real team signs in with email and password.",
  shop: "Agents work on free chats and their own. Admins can open every chat and change settings.",
};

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
    <Panel title="Team" text={me.isDemo ? TEAM_TEXT.demo : TEAM_TEXT.shop}>
      <ul className="flex flex-col divide-y divide-line">
        {desk.people.map(({ id, name, role }) => (
          <li key={id} className="flex min-h-13 items-center gap-3 py-2">
            <Avatar name={name} size={32} />
            <span className="flex-1 font-medium">{name}</span>
            <Tag>{ROLE_NAMES[role]}</Tag>
            {mayInvite && (
              <Button disabled={action.isPending} onClick={() => action.mutate({ type: "new_link", personId: id }, show(name))}>
                New sign-in link
              </Button>
            )}
          </li>
        ))}
      </ul>
      {link && <InviteLink key={link.url} {...link} />}
      {mayInvite && (
        <form onSubmit={invite} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <Field name="name" label="Name" type="text" />
          <Field name="email" label="Email" type="email" />
          <div className="flex flex-col gap-1">
            <span aria-hidden>Role</span>
            <Choice<Role> name="role" label="Role" value="agent" options={ROLES.map((role) => ({ value: role, label: ROLE_NAMES[role] }))} className="min-h-10 w-28" />
          </div>
          <Button type="submit" look="main" disabled={action.isPending} className="min-h-10">
            Add person
          </Button>
        </form>
      )}
    </Panel>
  );
}

function InviteLink({ name, url }: { name: string; url: string }) {
  return (
    <div className="arrive mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-tide-soft px-4 py-3 text-tide-ink">
      <p className="min-w-60 flex-1">
        Send this link to {name}. It works once. <code className="mt-1 block select-all break-all text-[13px]">{url}</code>
      </p>
      <CopyButton text={url} label="Copy link" />
    </div>
  );
}

function Field({ name, label, type }: { name: string; label: string; type: string }) {
  return (
    <label className="flex min-w-44 flex-1 flex-col gap-1">
      {label}
      <input name={name} type={type} required autoComplete="off" spellCheck={false} className={FIELD} />
    </label>
  );
}
