import { ArrowRight, Hand, MessageCircle, ShieldQuestion, Tag, type LucideIcon } from "lucide-react";
import type { DeskView } from "@/server/views";
import { needsPerson } from "./chats";
import type { InboxProps } from "./Desk";
import { Setup } from "./Setup";
import { TryIt } from "./TryIt";

interface Props {
  desk: DeskView;
  go: InboxProps["go"];
  /** A real shop that no customer has written to. */
  isNew: boolean;
  onPickCustomer: InboxProps["onPickCustomer"];
}

interface Idea {
  icon: LucideIcon;
  title: string;
  text: string;
  onClick: () => void;
}

/** Before a chat is open. In the demo it says what there is to see. */
export function Start({ desk, go, isNew, onPickCustomer }: Props) {
  const testChatId = desk.chats.find(({ isTest }) => isTest)?.id;
  if (isNew) return <Setup revision={desk.revision} testChatId={testChatId} go={go} />;
  if (!onPickCustomer) {
    return (
      <div className="m-auto flex w-full max-w-[460px] flex-col gap-6 p-6">
        <p className="text-center text-muted">Open a chat from the list. New messages appear here as they arrive.</p>
        <TryIt chatId={testChatId} go={go} />
      </div>
    );
  }
  const waiting = desk.chats.find(needsPerson);
  const ideas: Idea[] = [
    { icon: MessageCircle, title: "Sell a bike", text: "Send Imogen's messages from the phone, up to a booked test ride.", onClick: () => onPickCustomer("commuter") },
    { icon: Tag, title: "Turn a comment into a chat", text: "Theo asks for a price under a post and gets a private message.", onClick: () => onPickCustomer("comment") },
    { icon: ShieldQuestion, title: "Try to trick the assistant", text: "Dana claims a 40% discount that nobody approved.", onClick: () => onPickCustomer("haggler") },
  ];
  if (waiting) ideas.push({ icon: Hand, title: "Step in yourself", text: `${waiting.customer} needs a person. Open the chat and answer.`, onClick: () => go({ chatId: waiting.id }) });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[540px] flex-col justify-center gap-6 p-6">
        <div>
          <h2 className="text-[28px] leading-[1.15]">An assistant answers your customers. You step in when it matters.</h2>
          <p className="mt-3 text-[15px] text-muted">You have both sides here: the phone on the right is a customer&apos;s, this desk is the shop&apos;s. Pick a story and send its messages from the phone.</p>
        </div>
        <ul className="overflow-hidden rounded-2xl border border-line bg-raised">
          {ideas.map(({ icon: Icon, title, text, onClick }) => (
            <li key={title} className="border-line not-first:border-t">
              <button type="button" onClick={onClick} className="group flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors -outline-offset-2 hover:bg-hover">
                <Icon size={20} strokeWidth={1.8} aria-hidden className="shrink-0 text-muted" />
                <span className="flex-1">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-muted">{text}</span>
                </span>
                <ArrowRight size={17} aria-hidden className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
