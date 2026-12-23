import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@/domain/money";
import { canChangeSettings } from "@/domain/permissions";
import type { ShopView } from "@/server/views";
import { api } from "../api";
import type { Me } from "../App";
import { Button } from "../parts";
import { useAction } from "../useDesk";

/** What the assistant is allowed to know. */
export function Catalogue({ me, revision }: { me: Me; revision: number }) {
  const { data, error } = useQuery({ queryKey: ["shop", revision], queryFn: api.shop, placeholderData: keepPreviousData });
  if (error) return <p className="p-6 text-muted">{error.message}</p>;
  if (!data) return <p className="p-6 text-muted">Loading the catalogue</p>;
  return (
    <div tabIndex={0} role="region" aria-label="Catalogue" className="min-h-0 flex-1 overflow-y-auto px-4 py-5 lg:px-6">
      <h2 className="text-2xl">What the assistant knows</h2>
      <p className="mt-1 max-w-[62ch] text-muted">
        It reads prices and stock from here for every answer. A reply with a price that is not in this list is stopped before it is sent.
      </p>
      <ul className="mt-5 flex flex-col divide-y divide-line border-y border-line">
        {data.products.map((product) => (
          // A new price resets the field to it.
          <Bike key={`${product.sku} ${product.price}`} product={product} mayEdit={canChangeSettings(me)} />
        ))}
      </ul>
      <h2 className="mt-8 text-xl">Answers on the shop</h2>
      <dl className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-2">
        {data.faqs.map(({ topic, question, answer }) => (
          <div key={topic}>
            <dt className="font-medium">{question}</dt>
            <dd className="text-sm text-muted">{answer}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Bike({ product, mayEdit }: { product: ShopView["products"][number]; mayEdit: boolean }) {
  const { sku, name, summary, price, rangeKm, weightKg, heightMinCm, heightMaxCm, stock } = product;
  const [draft, setDraft] = useState(String(price));
  const action = useAction();
  const save = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({ type: "set_price", sku, price: Number(draft) });
  };
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
      <div className="min-w-60 flex-1">
        <h3 className="text-base">{name}</h3>
        <p className="text-sm">{summary}</p>
        <p className="text-sm text-muted">
          {rangeKm} km, {weightKg} kg, riders {heightMinCm} to {heightMaxCm} cm, {stock > 0 ? `${stock} in stock` : "on back order"}
        </p>
      </div>
      {mayEdit ? (
        <form onSubmit={save} className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm text-muted">
            A$
            <input
              aria-label={`Price of the ${name}`}
              type="number"
              min={1}
              max={100000}
              step={1}
              required
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="min-h-9 w-24 rounded-lg border border-line bg-paper px-2 text-base tabular-nums text-ink"
            />
          </label>
          <Button type="submit" disabled={draft === String(price) || action.isPending}>
            Save price
          </Button>
        </form>
      ) : (
        <p className="tabular-nums">{formatMoney(price)}</p>
      )}
    </li>
  );
}
