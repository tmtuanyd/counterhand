import { ArrowUp, BatteryMedium, Heart, Signal, Wifi } from "lucide-react";
import { useState, type CSSProperties, type FormEvent } from "react";
import type { Script } from "@/agent/scripts";
import type { Channel } from "@/domain/types";
import type { PhoneView } from "@/server/views";
import { api } from "../api";
import { BikeDrawing } from "../BikeDrawing";
import { ChannelGlyph, CHANNELS } from "../kit/Channel";
import { firstName } from "../names";
import { useShop } from "../ShopContext";
import { useChange } from "../useDesk";
import { useScrollToEnd } from "../useScrollToEnd";

/** Close enough to each app that a visitor knows where they are. */
const SKINS: Record<Channel, Record<"--wall" | "--bar" | "--mine" | "--mine-ink" | "--theirs" | "--send", string>> = {
  whatsapp: {
    "--wall": "light-dark(#f1ebe3, #0d171c)",
    "--bar": "light-dark(#ffffff, #1c282e)",
    "--mine": "light-dark(#d8f8d0, #0b5345)",
    "--mine-ink": "light-dark(#13231a, #ecf7f1)",
    "--theirs": "light-dark(#ffffff, #223038)",
    "--send": "#0f7a4c",
  },
  instagram: {
    "--wall": "light-dark(#ffffff, #0c0c0f)",
    "--bar": "light-dark(#ffffff, #0c0c0f)",
    "--mine": "linear-gradient(160deg, #b02a8f, #6a3fd0)",
    "--mine-ink": "#ffffff",
    "--theirs": "light-dark(#efeff2, #26262b)",
    "--send": "linear-gradient(160deg, #b02a8f, #6a3fd0)",
  },
  messenger: {
    "--wall": "light-dark(#ffffff, #0f1115)",
    "--bar": "light-dark(#ffffff, #0f1115)",
    "--mine": "#0a62d6",
    "--mine-ink": "#ffffff",
    "--theirs": "light-dark(#edeff3, #292c33)",
    "--send": "#0a62d6",
  },
};

interface Props {
  phone: PhoneView | null;
  script: Script;
  now: string;
  onWrite: () => void;
}

export function Phone({ phone, script, now, onWrite }: Props) {
  const { name } = useShop().shop;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[44px] bg-[#0a070b] p-[9px] text-ink shadow-[0_0_0_1px_var(--shell-line)] lg:max-h-[800px]"
      style={SKINS[script.channel] as CSSProperties}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[35px] [background:var(--wall)]">
        <div className="[background:var(--bar)]">
          <StatusBar now={now} />
          <header className="flex items-center gap-2.5 border-b border-line px-4 pb-2.5 pt-1">
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#1f7a8c] font-semibold text-white">
              {name[0]}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[15px]">{name}</h2>
              <p className="truncate text-xs text-muted">{phone?.isTyping ? "typing…" : `${firstName(script.customer.name)}'s ${CHANNELS[script.channel].name}`}</p>
            </div>
            <ChannelGlyph channel={script.channel} size={19} isDecoration />
          </header>
        </div>
        <Screen phone={phone} script={script} />
        <Keyboard phone={phone} script={script} onWrite={onWrite} />
      </div>
    </div>
  );
}

function StatusBar({ now }: { now: string }) {
  const { time } = useShop();
  return (
    <div aria-hidden className="relative flex h-9 items-center justify-between px-6 pt-1 text-xs font-semibold tabular-nums">
      {time(now).replace(/ .m$/, "")}
      <span className="absolute left-1/2 top-2 h-[22px] w-[78px] -translate-x-1/2 rounded-full bg-[#0a070b]" />
      <span className="flex items-center gap-1">
        <Signal size={13} />
        <Wifi size={13} />
        <BatteryMedium size={17} />
      </span>
    </div>
  );
}

function Screen({ phone, script }: { phone: PhoneView | null; script: Script }) {
  const end = useScrollToEnd<HTMLDivElement>(`${phone?.messages.length} ${phone?.isTyping} ${Boolean(phone?.comment?.publicReply)}`);
  const { time } = useShop();
  const messages = phone?.messages ?? [];
  return (
    // Focusable, so the keyboard can scroll it.
    <div ref={end} tabIndex={0} role="log" aria-label="Messages on the phone" className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3 -outline-offset-4">
      {script.comment && phone?.post && <Post phone={phone} name={script.customer.name} />}
      {phone && !script.comment && messages.length === 0 && (
        <p className="m-auto max-w-56 rounded-2xl px-4 py-3 text-center text-[13px] [background:var(--theirs)]">
          {firstName(script.customer.name)} {script.title[0]?.toLowerCase()}
          {script.title.slice(1)}. Send the first message for them.
        </p>
      )}
      {messages.map(({ id, author, body, createdAt, personName }, index) => {
        const isMine = author === "customer";
        const isLast = (messages[index + 1]?.author === "customer") !== isMine || index === messages.length - 1;
        return (
          <div key={id} className={`arrive flex max-w-[85%] flex-col ${isMine ? "self-end" : "self-start"} ${isLast ? "mb-2.5" : "mb-1"}`}>
            <p
              className={`whitespace-pre-line break-words rounded-[18px] px-3 py-2 text-sm leading-[1.38] ${isMine ? "text-(--mine-ink) [background:var(--mine)]" : "[background:var(--theirs)]"} ${isLast ? (isMine ? "rounded-br-[5px]" : "rounded-bl-[5px]") : ""}`}
            >
              {body}
            </p>
            {isLast && (
              <span className={`mt-1 px-1.5 text-[11px] text-ink/70 ${isMine ? "self-end" : ""}`}>
                {personName ? `${firstName(personName)}, ` : ""}
                {time(createdAt)}
              </span>
            )}
          </div>
        );
      })}
      {phone?.isTyping && (
        <p className="arrive flex gap-1 self-start rounded-[18px] rounded-bl-[5px] px-3.5 py-3.5 [background:var(--theirs)]" aria-label="The shop is typing">
          {[0, 1, 2].map((dot) => (
            <span key={dot} className="typing-dot size-1.5 rounded-full bg-muted" style={{ animationDelay: `${dot * 160}ms` }} />
          ))}
        </p>
      )}
    </div>
  );
}

/** A post with its comments. */
function Post({ phone: { post, comment }, name }: { phone: PhoneView; name: string }) {
  const { money } = useShop();
  if (!post) return null;
  return (
    <figure className="mb-3 shrink-0 overflow-hidden rounded-2xl border border-line bg-raised text-[13px]">
      <div className="bg-tide-soft px-5 pt-3">
        <BikeDrawing sku={post.sku} className="w-full" />
        <span className="sr-only">
          {post.product}, {money(post.price)} in the catalogue
        </span>
      </div>
      <figcaption className="px-3 py-2.5">
        <Heart size={16} aria-hidden className="float-right mt-0.5 text-muted" />
        <b className="font-semibold">tidewaterbikes</b> {post.caption}
      </figcaption>
      {comment && (
        <div className="arrive flex flex-col gap-1.5 border-t border-line px-3 py-2.5">
          <p>
            <b className="font-semibold">{name}</b> {comment.body}
          </p>
          {comment.publicReply && (
            <p className="arrive pl-4 text-muted">
              <b className="font-semibold text-ink">tidewaterbikes</b> {comment.publicReply}
            </p>
          )}
        </div>
      )}
    </figure>
  );
}

function Keyboard({ phone, script, onWrite }: { phone: PhoneView | null; script: Script; onWrite: () => void }) {
  const [text, setText] = useState("");
  const write = useChange((words: string | null) => api.writeAsCustomer(script.id, words));
  const send = (words: string | null) => {
    onWrite();
    write.mutate(words);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    send(text);
    setText("");
  };
  const said = phone?.messages.filter(({ author }) => author === "customer").map(({ body }) => body) ?? [];
  const needsComment = script.comment && !phone?.comment;
  // The next line only makes sense after exactly the lines before it.
  const isOnScript = said.every((line, index) => line === script.lines[index]);
  const next = needsComment ? script.comment?.text : isOnScript ? script.lines[said.length] : undefined;
  const isWaiting = write.isPending || !phone || phone.isTyping || phone.webhooks.some(({ isHandled }) => !isHandled);
  const round = "flex size-8 shrink-0 items-center justify-center rounded-full text-white [background:var(--send)]";
  return (
    <div className="flex flex-col gap-2 border-t border-line px-3 pb-2 pt-3 [background:var(--bar)]">
      {next && (
        <button
          type="button"
          disabled={isWaiting}
          onClick={() => send(needsComment ? null : next)}
          className="group flex items-center gap-2.5 rounded-[18px] border border-line bg-raised py-2 pl-3.5 pr-2 text-left text-sm font-medium leading-[1.35] shadow-lift transition hover:-translate-y-px active:translate-y-0 disabled:pointer-events-none disabled:opacity-45 disabled:shadow-none"
        >
          <span className="flex-1">{needsComment ? `Comment “${next}”` : next}</span>
          <span className={round}>
            <ArrowUp size={17} strokeWidth={2.4} aria-hidden />
          </span>
        </button>
      )}
      {!needsComment && (
        <form onSubmit={submit} className="flex items-center gap-1.5 rounded-full border border-line bg-raised pl-3.5 pr-1 focus-within:border-muted">
          <input
            name="message"
            aria-label="Write something else as the customer"
            placeholder={next ? "Or write something else…" : "Write as the customer…"}
            autoComplete="off"
            value={text}
            maxLength={500}
            onChange={(event) => setText(event.target.value)}
            className="min-h-10 min-w-0 flex-1 bg-transparent text-base outline-none lg:text-sm"
          />
          <button type="submit" aria-label="Send" disabled={!text.trim() || write.isPending} className={`${round} transition-opacity disabled:opacity-0`}>
            <ArrowUp size={17} strokeWidth={2.4} aria-hidden />
          </button>
        </form>
      )}
      <span aria-hidden className="mx-auto mt-0.5 h-1 w-28 rounded-full bg-ink/80" />
    </div>
  );
}
