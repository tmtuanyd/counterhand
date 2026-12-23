import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { canChangeSettings } from "@/domain/permissions";
import { PRODUCTS } from "@/seed/shop";
import type { ShopView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { BikeDrawing } from "../BikeDrawing";
import { Button } from "../kit/Button";
import { Page, Panel } from "../kit/Page";
import { Skeleton, Tag } from "../kit/Status";
import { useShop } from "../ShopContext";
import { AnswerForm, DAYS, ProductForm, ShopForm, type AnswerView, type ProductView } from "./CatalogueForms";
import { ImportForm } from "./ImportForm";

type Editing = { form: "shop" } | { form: "import" } | { form: "product"; product: ProductView | null } | { form: "answer"; answer: AnswerView | null };

/** What the assistant is allowed to know, and where the owner writes it. */
export function Catalogue({ me, revision }: { me: Me; revision: number }) {
  const { data, error } = useQuery({ queryKey: ["shop", revision], queryFn: api.shop, placeholderData: keepPreviousData });
  const { shop } = useShop();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const edit = canChangeSettings(me) ? setEditing : null;
  return (
    <Page title="Catalogue" text="What the assistant knows. It reads prices and stock from here for every answer, and a reply with any other price is stopped before it is sent.">
      {error ? <p role="alert">{error.message}</p> : data ? <Content catalogue={data} edit={edit} isDrawn={me.isDemo} /> : <Skeleton label="Loading the catalogue…" />}
      {editing?.form === "shop" && <ShopForm shop={shop} onClose={close} />}
      {editing?.form === "product" && <ProductForm product={editing.product} currency={shop.currency} onClose={close} />}
      {editing?.form === "import" && <ImportForm onClose={close} />}
      {editing?.form === "answer" && <AnswerForm answer={editing.answer} onClose={close} />}
    </Page>
  );
}

type Edit = ((editing: Editing) => void) | null;

function Content({ catalogue: { products, faqs }, edit, isDrawn }: { catalogue: ShopView; edit: Edit; isDrawn: boolean }) {
  return (
    <>
      <About edit={edit} />
      <section aria-label="Products" className="flex flex-col gap-3">
        <div className="flex min-h-9 items-center justify-between gap-4">
          <h2 className="text-lg">
            Products <span className="font-normal tabular-nums text-muted">{products.length}</span>
          </h2>
          {edit && (
            <div className="flex gap-2">
              <Button onClick={() => edit({ form: "import" })}>Import</Button>
              <Button look="main" onClick={() => edit({ form: "product", product: null })}>
                <Plus size={16} aria-hidden /> Add product
              </Button>
            </div>
          )}
        </div>
        {products.length === 0 && <Empty>No products yet. The assistant can only recommend and quote what is listed here.</Empty>}
        <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          {products.map((product) => (
            <Product key={product.sku} product={product} edit={edit} isDrawn={isDrawn && BIKES.has(product.sku)} />
          ))}
        </ul>
      </section>
      <Panel
        title="Answers on the shop"
        text="The assistant looks these up when a customer asks how the shop works."
        aside={
          edit && (
            <Button onClick={() => edit({ form: "answer", answer: null })}>
              <Plus size={16} aria-hidden /> Add answer
            </Button>
          )
        }
      >
        {faqs.length === 0 && <Empty>No answers yet. Start with delivery, returns and opening hours.</Empty>}
        <dl className="grid gap-x-10 gap-y-5 @2xl:grid-cols-2">
          {faqs.map((faq) => (
            <div key={faq.topic} className="min-w-0">
              <dt className="flex min-h-9 items-center justify-between gap-2 font-semibold">
                <span className="min-w-0 break-words">{faq.question}</span>
                {edit && <EditButton label={`Edit the answer to: ${faq.question}`} onClick={() => edit({ form: "answer", answer: faq })} />}
              </dt>
              <dd className="whitespace-pre-line break-words text-muted">{faq.answer}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}

function About({ edit }: { edit: Edit }) {
  const { shop, money } = useShop();
  const { name, about, currency, timeZone, deliveryFee, visitName, bookingDays, bookingTimes } = shop;
  const days = DAYS.filter((_, day) => bookingDays.includes(day)).join(", ");
  const facts = [
    ["Prices in", currency],
    ["Shop time", timeZone.split("/").at(-1)?.replaceAll("_", " ")],
    ["Delivery", deliveryFee === null ? "Pickup only" : deliveryFee === 0 ? "Free" : money(deliveryFee)],
    ["Bookings", `${visitName ? `${visitName} or call` : "Calls"}${days && bookingTimes.length > 0 ? `, ${days}` : ", no times set"}`],
  ];
  return (
    <section aria-label="About the shop" className="rounded-2xl bg-wash p-4 @2xl:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg">{name}</h2>
          <p className="mt-1 max-w-[72ch] whitespace-pre-line break-words text-muted">{about || "Nothing written yet. Tell the assistant what you sell, where you are, and what to ask before it recommends something."}</p>
        </div>
        {edit && (
          <Button onClick={() => edit({ form: "shop" })}>
            <Pencil size={15} aria-hidden /> Edit
          </Button>
        )}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 border-t border-line pt-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className="font-medium first-letter:uppercase">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The sample shop has drawings of its bikes. */
const BIKES = new Set(PRODUCTS.map(({ sku }) => sku));

function Product({ product, edit, isDrawn }: { product: ProductView; edit: Edit; isDrawn: boolean }) {
  const { money } = useShop();
  const { sku, name, summary, price, details, stock } = product;
  const availability = stock === null ? <Tag tone="good">Available</Tag> : stock > 0 ? <Tag tone="good">{stock} in stock</Tag> : <Tag>Out of stock</Tag>;
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-raised">
      {isDrawn && (
        <div className="relative bg-wash px-8 pb-3 pt-8">
          <BikeDrawing sku={sku} className="mx-auto w-full max-w-56" />
          <span className="absolute right-3 top-3">{availability}</span>
        </div>
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h3 className="min-w-0 break-words text-base">{name}</h3>
            {!isDrawn && availability}
          </div>
          {summary && <p className="mt-0.5 break-words text-muted">{summary}</p>}
        </div>
        {details.length > 0 && (
          <dl className="grid gap-y-1 text-[13px]">
            {details.map(({ label, value }) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="shrink-0 text-muted">{label}</dt>
                <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-auto flex min-h-9 items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-lg font-semibold tabular-nums">{money(price)}</p>
          {edit && <EditButton label={`Edit ${name}`} onClick={() => edit({ form: "product", product })} />}
        </div>
      </div>
    </li>
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button look="bare" aria-label={label} onClick={onClick}>
      <Pencil size={15} aria-hidden />
    </Button>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-wash px-4 py-6 text-center text-muted">{children}</p>;
}
