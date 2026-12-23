import { Heart, SendHorizontal } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SCRIPTS, type Script } from "@/agent/scripts";
import { formatMoney } from "@/domain/money";
import { formatTime } from "@/domain/time";
import type { DeskView, PhoneView } from "@/server/views";
import { api } from "./api";
import { ChannelIcon, CHANNELS } from "./parts";
import { useChange } from "./useDesk";
import { useScrollToEnd } from "./useScrollToEnd";

interface Props {
  desk: DeskView;
  scriptId: string;
  onPick: (scriptId: string) => void;
  onWrite: () => void;
}

export function Phone({ desk, scriptId, onPick, onWrite }: Props) {
  const script = SCRIPTS.find(({ id }) => id === scriptId) ?? SCRIPTS[0];
  if (!script) return null;
  // While another customer's data is on its way, the last one stays in `desk`. Do not show it under the new name.
  const phone = desk.phone?.scriptId === script.id ? desk.phone : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 lg:p-5">
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Play a customer">
        {SCRIPTS.map(({ id, channel, customer }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === script.id}
            onClick={() => onPick(id)}
            className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs text-muted transition hover:bg-soft aria-checked:bg-paper aria-checked:font-semibold aria-checked:text-ink aria-checked:shadow-sm"
          >
            <ChannelIcon channel={channel} size={18} />
            {firstName(customer.name)}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[30px] border-[7px] border-counter bg-paper">
        <header className="border-b border-line px-4 pb-2.5 pt-3">
          <h2 className="text-lg">Tidewater Bikes</h2>
          <p className="text-xs text-muted">
            {CHANNELS[script.channel].name} on {firstName(script.customer.name)}&apos;s phone
          </p>
        </header>
        <Screen phone={phone} script={script} />
        <Keyboard phone={phone} script={script} onWrite={onWrite} />
      </div>
    </div>
  );
}

function Screen({ phone, script }: { phone: PhoneView | null; script: Script }) {
  const end = useScrollToEnd<HTMLDivElement>(`${script.id} ${phone?.messages.length} ${phone?.isTyping} ${Boolean(phone?.comment?.publicReply)}`);
  return (
    // Focusable, so the keyboard can scroll it.
    <div ref={end} tabIndex={0} role="log" aria-label="Messages on the phone" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-3">
      {script.comment && phone?.post && <Post phone={phone} name={script.customer.name} />}
      {phone && !script.comment && phone.messages.length === 0 && <p className="m-auto max-w-52 text-center text-sm text-muted">{script.title}. Send the first message below.</p>}
      {phone?.messages.map(({ id, author, body, createdAt, personName }) => {
        const isMine = author === "customer";
        return (
          <div key={id} className={`arrive flex max-w-[86%] flex-col ${isMine ? "self-end" : "self-start"}`}>
            <p className={`whitespace-pre-line rounded-2xl px-3 py-2 text-sm ${isMine ? "rounded-br-md bg-tint" : "rounded-bl-md bg-soft"}`}>{body}</p>
            <span className={`mt-0.5 px-1 text-[11px] text-muted ${isMine ? "self-end" : ""}`}>
              {personName ? `${firstName(personName)}, ` : ""}
              {formatTime(new Date(createdAt))}
            </span>
          </div>
        );
      })}
      {phone?.isTyping && (
        <p className="flex gap-1 self-start rounded-2xl rounded-bl-md bg-soft px-3 py-3" aria-label="The shop is typing">
          {[0, 1, 2].map((dot) => (
            <span key={dot} className="typing-dot size-1.5 rounded-full bg-muted" style={{ animationDelay: `${dot * 160}ms` }} />
          ))}
        </p>
      )}
    </div>
  );
}

/** A post with its comments. The bike is drawn, because the shop has no photos. */
function Post({ phone: { post, comment }, name }: { phone: PhoneView; name: string }) {
  if (!post) return null;
  return (
    <figure className="mb-1 overflow-hidden rounded-2xl border border-line text-sm">
      <CargoBike label={`${post.product}, ${formatMoney(post.price)} in the catalogue`} />
      <figcaption className="px-3 py-2">
        <Heart size={15} aria-hidden className="float-right mt-0.5 text-muted" />
        <b className="font-semibold">tidewaterbikes</b> {post.caption}
      </figcaption>
      {comment && (
        <div className="arrive flex flex-col gap-1 border-t border-line px-3 py-2">
          <p>
            <b className="font-semibold">{name}</b> {comment.body}
          </p>
          {comment.publicReply && (
            <p className="pl-4 text-muted">
              <b className="font-semibold text-ink">tidewaterbikes</b> {comment.publicReply}
            </p>
          )}
        </div>
      )}
    </figure>
  );
}

function CargoBike({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 300 130" role="img" aria-label={label} className="block w-full bg-tint">
      <path d="M0 112h300v18H0z" fill="var(--line)" />
      <g fill="none" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="72" cy="92" r="21" />
        <circle cx="236" cy="90" r="24" />
        <path d="M72 92h72l58-46M144 92l-16-52M128 62h76M236 90l-34-52M196 32h18M118 38h22M40 62h88M72 92 58 62" />
        <circle cx="144" cy="92" r="7" />
      </g>
      <path d="M44 34h30a8 8 0 0 1 8 8v16H44zM86 34h26v24H86z" fill="var(--instagram)" />
    </svg>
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
  return (
    <div className="flex flex-col gap-2 border-t border-line p-3">
      {next && (
        <button
          type="button"
          disabled={isWaiting}
          onClick={() => send(needsComment ? null : next)}
          className="flex items-center gap-2 rounded-2xl bg-action px-3.5 py-2.5 text-left text-sm font-medium text-on-action transition disabled:opacity-45"
        >
          <span className="flex-1">{needsComment ? `Comment "${next}"` : next}</span>
          <SendHorizontal size={17} aria-hidden className="shrink-0" />
        </button>
      )}
      {!needsComment && (
        <form onSubmit={submit} className="flex gap-1.5">
          <input
            aria-label="Write something else as the customer"
            placeholder={next ? "Or write something else" : "Write as the customer"}
            value={text}
            maxLength={500}
            onChange={(event) => setText(event.target.value)}
            className="min-h-10 min-w-0 flex-1 rounded-full border border-line bg-paper px-3.5 text-base lg:text-sm"
          />
          <button type="submit" aria-label="Send" disabled={!text.trim() || write.isPending} className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line disabled:opacity-40">
            <SendHorizontal size={16} aria-hidden />
          </button>
        </form>
      )}
    </div>
  );
}

const firstName = (name: string) => name.split(/[ .]/)[0] ?? name;
