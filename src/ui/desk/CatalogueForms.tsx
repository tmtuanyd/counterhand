import { Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { CURRENCIES, type Currency } from "@/domain/money";
import type { ShopProfile } from "@/domain/shop";
import type { DeskAction } from "@/server/desk";
import type { ShopView } from "@/server/views";
import { Button } from "../kit/Button";
import { Choice } from "../kit/Choice";
import { Dialog } from "../kit/Dialog";
import { AREA, Editor, FIELD, Labelled } from "../kit/Form";
import { Toggle } from "../kit/Toggle";
import { useAction } from "../useDesk";

export type ProductView = ShopView["products"][number];
export type AnswerView = ShopView["faqs"][number];

/** Saves, and closes the dialog once the server has agreed. What went wrong stays next to the fields. */
function useEditor(onClose: () => void) {
  const action = useAction({ isShownInPlace: true });
  return { save: (change: DeskAction) => action.mutate(change, { onSuccess: onClose }), isBusy: action.isPending, problem: action.error?.message };
}

const read = (values: FormData, name: string) => String(values.get(name) ?? "").trim();

export function ProductForm({ product, currency, onClose }: { product: ProductView | null; currency: Currency; onClose: () => void }) {
  const { save, ...state } = useEditor(onClose);
  const [isCounted, setIsCounted] = useState(product ? product.stock !== null : true);
  const [details, setDetails] = useState(() => (product?.details ?? [{ label: "", value: "" }]).map((detail, id) => ({ ...detail, id })));
  const change = (id: number, field: Partial<{ label: string; value: string }>) => setDetails(details.map((detail) => (detail.id === id ? { ...detail, ...field } : detail)));
  const submit = (values: FormData) =>
    save({
      type: "save_product",
      sku: product?.sku,
      name: read(values, "name"),
      summary: read(values, "summary"),
      price: Number(values.get("price")),
      stock: isCounted ? Number(values.get("stock")) : null,
      details: details.map(({ label, value }) => ({ label: label.trim(), value: value.trim() })).filter(({ label, value }) => label && value),
    });
  return (
    <Dialog title={product ? `Edit ${product.name}` : "Add a product"} text="The assistant recommends it from what you write here." onClose={onClose}>
      <Editor
        {...state}
        onSave={submit}
        onCancel={onClose}
        remove={product ? { label: "Remove product", onRemove: () => save({ type: "remove_product", sku: product.sku }) } : undefined}
      >
        <Labelled label="Name">
          <input name="name" required maxLength={80} autoComplete="off" defaultValue={product?.name} className={FIELD} />
        </Labelled>
        <Labelled label="What it is, in one sentence">
          <textarea name="summary" rows={2} maxLength={300} defaultValue={product?.summary} className={AREA} />
        </Labelled>
        <div className="grid grid-cols-2 items-start gap-4">
          <Labelled label={`Price in ${currency}`}>
            <input name="price" type="number" inputMode="decimal" required min={0.01} max={1_000_000_000} step={0.01} defaultValue={product?.price} className={`${FIELD} tabular-nums`} />
          </Labelled>
          <div className="flex min-w-0 flex-col gap-1.5">
            {isCounted ? (
              <Labelled label="In stock">
                <input name="stock" type="number" inputMode="numeric" required min={0} max={1_000_000} step={1} defaultValue={product?.stock ?? 1} className={`${FIELD} tabular-nums`} />
              </Labelled>
            ) : (
              <p className="flex min-h-[62px] flex-col gap-1.5">
                <span className="font-medium">In stock</span>
                <span className="flex min-h-10 items-center text-muted">Always available</span>
              </p>
            )}
            <Toggle label="Count the stock" isOn={isCounted} onChange={setIsCounted} />
          </div>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-0.5 font-medium">Details customers ask about</legend>
          <p className="text-[13px] text-muted">For example size, material, colours, or how many people it serves.</p>
          {details.map(({ id, label, value }, index) => (
            <div key={id} className="flex gap-2">
              <input aria-label={`Detail ${index + 1}, name`} placeholder="Size" maxLength={40} value={label} onChange={(event) => change(id, { label: event.target.value })} className={`${FIELD} flex-[2]`} />
              <input aria-label={`Detail ${index + 1}, value`} placeholder="S to XL" maxLength={120} value={value} onChange={(event) => change(id, { value: event.target.value })} className={`${FIELD} flex-[3]`} />
              <Button look="bare" aria-label={`Remove detail ${index + 1}`} className="min-h-10 px-2.5" onClick={() => setDetails(details.filter((detail) => detail.id !== id))}>
                <X size={16} aria-hidden />
              </Button>
            </div>
          ))}
          {details.length < 12 && (
            <Button className="self-start" onClick={() => setDetails([...details, { id: Math.max(-1, ...details.map(({ id }) => id)) + 1, label: "", value: "" }])}>
              <Plus size={15} aria-hidden /> Add detail
            </Button>
          )}
        </fieldset>
      </Editor>
    </Dialog>
  );
}

export function AnswerForm({ answer, onClose }: { answer: AnswerView | null; onClose: () => void }) {
  const { save, ...state } = useEditor(onClose);
  return (
    <Dialog title={answer ? "Edit answer" : "Add an answer"} text="The assistant uses it word for word where it matters: prices, times and conditions." onClose={onClose}>
      <Editor
        {...state}
        onSave={(values) => save({ type: "save_answer", topic: answer?.topic, question: read(values, "question"), answer: read(values, "answer") })}
        onCancel={onClose}
        remove={answer ? { label: "Remove answer", onRemove: () => save({ type: "remove_answer", topic: answer.topic }) } : undefined}
      >
        <Labelled label="Question">
          <input name="question" required maxLength={120} autoComplete="off" placeholder="Do you deliver?" defaultValue={answer?.question} className={FIELD} />
        </Labelled>
        <Labelled label="Answer">
          <textarea name="answer" required rows={5} maxLength={1000} defaultValue={answer?.answer} className={AREA} />
        </Labelled>
      </Editor>
    </Dialog>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FROM_MONDAY = [1, 2, 3, 4, 5, 6, 0];

export function ShopForm({ shop, onClose }: { shop: ShopProfile; onClose: () => void }) {
  const { save, ...state } = useEditor(onClose);
  const [currency, setCurrency] = useState(shop.currency);
  const [delivers, setDelivers] = useState(shop.deliveryFee !== null);
  const [takesVisits, setTakesVisits] = useState(shop.visitName !== null);
  const zones = useId();
  const submit = (values: FormData) =>
    save({
      type: "save_shop",
      profile: {
        name: read(values, "name"),
        about: read(values, "about"),
        currency,
        timeZone: read(values, "timeZone"),
        deliveryFee: delivers ? Number(values.get("deliveryFee")) : null,
        visitName: takesVisits ? read(values, "visitName") : null,
        bookingDays: values.getAll("day").map(Number),
        bookingTimes: read(values, "times").split(/[\s,;]+/).filter(Boolean),
      },
    });
  return (
    <Dialog title="About the shop" text="The assistant reads this before every answer." onClose={onClose}>
      <Editor {...state} onSave={submit} onCancel={onClose}>
        <Labelled label="Name">
          <input name="name" required maxLength={60} autoComplete="off" defaultValue={shop.name} className={FIELD} />
        </Labelled>
        <Labelled label="In your own words" hint="What you sell, where you are, what to ask a customer before recommending something.">
          <textarea name="about" rows={5} maxLength={1500} defaultValue={shop.about} className={AREA} />
        </Labelled>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span aria-hidden className="font-medium">
              Currency
            </span>
            <Choice<Currency> label="Currency" value={currency} options={CURRENCIES.map((code) => ({ value: code, label: code }))} onChange={setCurrency} className="min-h-10" />
          </div>
          <Labelled label="Time zone">
            <input name="timeZone" required list={zones} autoComplete="off" spellCheck={false} defaultValue={shop.timeZone} className={FIELD} />
            <datalist id={zones}>
              {Intl.supportedValuesOf("timeZone").map((zone) => (
                <option key={zone} value={zone} />
              ))}
            </datalist>
          </Labelled>
        </div>
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <Toggle label="We deliver" isOn={delivers} onChange={setDelivers} />
          {delivers && (
            <Labelled label={`Delivery fee in ${currency}`} hint="Added to every order with delivery. 0 when it is free.">
              <input name="deliveryFee" type="number" inputMode="decimal" required min={0} step={0.01} defaultValue={shop.deliveryFee ?? 0} className={`${FIELD} tabular-nums`} />
            </Labelled>
          )}
        </div>
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <Toggle label="Customers can visit us" isOn={takesVisits} onChange={setTakesVisits} />
          {takesVisits && (
            <Labelled label="What a visit is called" hint="Such as test ride, fitting or tasting.">
              <input name="visitName" required maxLength={40} autoComplete="off" defaultValue={shop.visitName ?? "visit"} className={FIELD} />
            </Labelled>
          )}
          <fieldset>
            <legend className="mb-1.5 font-medium">Days for visits and calls</legend>
            <div className="flex flex-wrap gap-1.5">
              {FROM_MONDAY.map((day) => (
                <label
                  key={day}
                  className="flex min-h-9 cursor-pointer items-center rounded-[9px] border border-line px-3 font-medium text-muted transition-colors hover:bg-hover has-checked:border-action has-checked:bg-action has-checked:text-on-action has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                >
                  <input type="checkbox" name="day" value={day} defaultChecked={shop.bookingDays.includes(day)} className="sr-only" />
                  {DAYS[day]}
                </label>
              ))}
            </div>
          </fieldset>
          <Labelled label="Times" hint="In shop time, separated by commas.">
            <input name="times" autoComplete="off" placeholder="10:00, 14:30" pattern="\s*(([01]\d|2[0-3]):[0-5]\d[\s,;]*)*" title="Times as 09:30, separated by commas" defaultValue={shop.bookingTimes.join(", ")} className={`${FIELD} tabular-nums`} />
          </Labelled>
        </div>
      </Editor>
    </Dialog>
  );
}

export { DAYS };
