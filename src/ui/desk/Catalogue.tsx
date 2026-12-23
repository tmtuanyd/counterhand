import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { formatMoney } from "@/domain/money";
import { canChangeSettings } from "@/domain/permissions";
import type { ShopView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { BikeDrawing } from "../BikeDrawing";
import { Button } from "../kit/Button";
import { Page, Panel } from "../kit/Page";
import { Skeleton, Tag } from "../kit/Status";
import { useAction } from "../useDesk";

/** What the assistant is allowed to know. */
export function Catalogue({ me, revision }: { me: Me; revision: number }) {
  const { data, error } = useQuery({ queryKey: ["shop", revision], queryFn: api.shop, placeholderData: keepPreviousData });
  return (
    <Page title="Catalogue" text="What the assistant knows. It reads prices and stock from here for every answer, and a reply with any other price is stopped before it is sent.">
      {error ? <p role="alert">{error.message}</p> : data ? <Content shop={data} mayEdit={canChangeSettings(me)} /> : <Skeleton label="Loading the catalogue…" />}
    </Page>
  );
}

function Content({ shop, mayEdit }: { shop: ShopView; mayEdit: boolean }) {
  return (
    <>
      <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        {shop.products.map((product) => (
          // A new price resets the field to it.
          <Bike key={`${product.sku} ${product.price}`} product={product} mayEdit={mayEdit} />
        ))}
      </ul>
      <Panel title="Answers on the shop" text="The assistant looks these up when a customer asks how the shop works.">
        <dl className="grid gap-x-10 gap-y-5 @2xl:grid-cols-2">
          {shop.faqs.map(({ topic, question, answer }) => (
            <div key={topic}>
              <dt className="font-semibold">{question}</dt>
              <dd className="mt-0.5 text-muted">{answer}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}

function Bike({ product, mayEdit }: { product: ShopView["products"][number]; mayEdit: boolean }) {
  const { sku, name, summary, price, rangeKm, weightKg, heightMinCm, heightMaxCm, stock } = product;
  const facts = [
    ["Range", `${rangeKm} km`],
    ["Weight", `${weightKg} kg`],
    ["Rider", `${heightMinCm} to ${heightMaxCm} cm`],
  ];
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-line bg-raised">
      <div className="relative bg-wash px-8 pb-3 pt-8">
        <BikeDrawing sku={sku} className="mx-auto w-full max-w-56" />
        <span className="absolute right-3 top-3">{stock > 0 ? <Tag tone="good">{stock} in stock</Tag> : <Tag>On back order</Tag>}</span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h2 className="text-base">{name}</h2>
          <p className="mt-0.5 text-muted">{summary}</p>
        </div>
        <dl className="mt-auto flex justify-between gap-3 text-[13px]">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t border-line pt-3">{mayEdit ? <Price sku={sku} name={name} price={price} /> : <p className="text-lg font-semibold tabular-nums">{formatMoney(price)}</p>}</div>
      </div>
    </li>
  );
}

function Price({ sku, name, price }: { sku: string; name: string; price: number }) {
  const [draft, setDraft] = useState(String(price));
  const id = useId();
  const action = useAction();
  const hasChanged = draft !== String(price);
  const save = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({ type: "set_price", sku, price: Number(draft) });
  };
  return (
    <form onSubmit={save} className="flex items-center gap-2">
      <label htmlFor={id} className="flex min-h-9 flex-1 items-center gap-1 rounded-[9px] border border-line px-2.5 text-muted transition-colors focus-within:border-muted">
        <span aria-hidden>A$</span>
        <input
          id={id}
          name="price"
          aria-label={`Price of the ${name}`}
          type="number"
          inputMode="numeric"
          autoComplete="off"
          min={1}
          max={100000}
          step={1}
          required
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full min-w-0 bg-transparent text-base font-semibold tabular-nums text-ink outline-none"
        />
      </label>
      <Button type="submit" look={hasChanged ? "main" : "quiet"} disabled={!hasChanged || action.isPending}>
        Save price
      </Button>
    </form>
  );
}
