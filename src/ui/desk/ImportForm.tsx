import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { readProducts, type ImportPlan } from "@/domain/csv";
import { Dialog } from "../kit/Dialog";
import { Editor } from "../kit/Form";
import { useShop } from "../ShopContext";
import { useEditor } from "./editor";

const SHOWN = 5;

/** A price list from Excel or Google Sheets. It shows what it understood before anything is saved. */
export function ImportForm({ onClose }: { onClose: () => void }) {
  const { save, ...state } = useEditor(onClose);
  const [file, setFile] = useState<{ name: string; plan: ImportPlan } | null>(null);
  const products = file?.plan.products ?? [];
  const open = async (picked: File | undefined) => {
    if (picked) setFile({ name: picked.name, plan: readProducts(await picked.text()) });
  };
  return (
    <Dialog title="Import products" text="Save your list as CSV. The first line names the columns." onClose={onClose}>
      <Editor {...state} saveLabel={products.length > 0 ? `Import ${products.length}` : "Import"} isReady={products.length > 0} onSave={() => save({ type: "import_products", products })} onCancel={onClose}>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-6 text-center transition-colors hover:bg-hover has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
          <FileSpreadsheet size={24} strokeWidth={1.6} aria-hidden className="text-muted" />
          <span className="max-w-full break-words font-medium">{file?.name ?? "Choose a CSV file"}</span>
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(event) => void open(event.target.files?.[0])} />
        </label>
        <p className="text-muted">
          “name” and “price” are needed, “description” and “stock” are optional. Every other column becomes a detail, such as size or colour. A product with the same name is replaced.
        </p>
        <div role="status" className="flex flex-col gap-3">
          {products.length > 0 && <Preview products={products} />}
          {file && file.plan.problems.length > 0 && (
            <ul className="rounded-xl bg-alert-soft px-4 py-3 text-alert-ink">
              {file.plan.problems.slice(0, SHOWN).map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
              {file.plan.problems.length > SHOWN && <li>And {file.plan.problems.length - SHOWN} more lines that will be left out.</li>}
            </ul>
          )}
        </div>
      </Editor>
    </Dialog>
  );
}

function Preview({ products }: { products: ImportPlan["products"] }) {
  const { money } = useShop();
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {products.slice(0, SHOWN).map(({ name, price, details }) => (
        <li key={name} className="flex items-baseline gap-3 px-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{name}</span>
            {details.length > 0 && <span className="block truncate text-[13px] text-muted">{details.map(({ label, value }) => `${label}: ${value}`).join(", ")}</span>}
          </span>
          <span className="tabular-nums">{money(price)}</span>
        </li>
      ))}
      {products.length > SHOWN && <li className="px-3 py-2 text-muted">And {products.length - SHOWN} more</li>}
    </ul>
  );
}
