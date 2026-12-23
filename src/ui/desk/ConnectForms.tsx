import type { ReactNode } from "react";
import type { ShopView } from "@/server/views";
import { CopyLine } from "../kit/Copy";
import { Dialog } from "../kit/Dialog";
import { Editor, FIELD, Labelled } from "../kit/Form";
import { read, useEditor } from "./editor";

type Webhook = NonNullable<ShopView["connections"]["webhook"]>;

interface Props {
  webhook: Webhook;
  onClose: () => void;
}

export function WhatsAppForm({ webhook, onClose }: Props) {
  const { save, ...state } = useEditor(onClose);
  return (
    <Dialog title="Connect WhatsApp" text="With your own app at developers.facebook.com. Both steps are in its WhatsApp section." onClose={onClose}>
      <Editor
        {...state}
        saveLabel="Connect"
        onSave={(values) => save({ type: "connect_whatsapp", phoneNumberId: read(values, "phoneNumberId"), businessId: read(values, "businessId"), token: read(values, "token"), appSecret: read(values, "appSecret") })}
        onCancel={onClose}
      >
        <WebhookStep webhook={webhook}>Under Configuration, enter this webhook and subscribe to “messages”.</WebhookStep>
        <Step number={2} text="Copy these from API Setup.">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Labelled label="Phone number ID">
              <input name="phoneNumberId" required inputMode="numeric" pattern="\s*\d{5,30}\s*" title="Digits only. It is not the phone number itself." autoComplete="off" className={`${FIELD} tabular-nums`} />
            </Labelled>
            <Labelled label="Business account ID">
              <input name="businessId" required inputMode="numeric" pattern="\s*\d{5,30}\s*" title="Digits only" autoComplete="off" className={`${FIELD} tabular-nums`} />
            </Labelled>
          </div>
          <Secret name="token" label="Access token" hint="The one on this page ends after a day. For daily work, use a system user's." />
          <AppSecret />
        </Step>
      </Editor>
    </Dialog>
  );
}

export function PageForm({ webhook, onClose }: Props) {
  const { save, ...state } = useEditor(onClose);
  return (
    <Dialog title="Connect Messenger and Instagram" text="One page token opens both, when the Instagram account is linked to the Facebook page." onClose={onClose}>
      <Editor {...state} saveLabel="Connect" onSave={(values) => save({ type: "connect_page", token: read(values, "token"), appSecret: read(values, "appSecret") })} onCancel={onClose}>
        <WebhookStep webhook={webhook}>In your app at developers.facebook.com, enter this webhook. Subscribe to “messages” and “feed” for the page, and to “messages” and “comments” for Instagram.</WebhookStep>
        <Step number={2} text="Copy these from the same app.">
          <Secret name="token" label="Page access token" hint="Use a long-lived one, or messages stop after an hour or two." />
          <AppSecret />
        </Step>
      </Editor>
    </Dialog>
  );
}

function WebhookStep({ webhook, children }: { webhook: Webhook; children: ReactNode }) {
  return (
    <Step number={1} text={children}>
      <div className="flex flex-col gap-3 rounded-xl bg-wash p-3">
        <CopyLine label="Callback URL" value={new URL(webhook.path, window.location.origin).href} />
        <CopyLine label="Verify token" value={webhook.verifyToken} />
      </div>
    </Step>
  );
}

function Step({ number, text, children }: { number: number; text: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-line pt-1 not-first:border-t not-first:pt-4">
      <p>
        <b className="font-semibold">{number}.</b> {text}
      </p>
      {children}
    </section>
  );
}

const AppSecret = () => <Secret name="appSecret" label="App secret" hint="Under App settings, Basic. It proves that a message really comes from Meta." />;

/** Hidden while typing, and never offered to a password manager: it belongs to the shop, not to this person. */
export function Secret({ name, label, hint }: { name: string; label: string; hint?: string }) {
  return (
    <Labelled label={label} hint={hint}>
      <input name={name} type="password" required minLength={10} autoComplete="off" data-1p-ignore data-lpignore="true" spellCheck={false} className={FIELD} />
    </Labelled>
  );
}
