import { PRODUCT_LIMIT, productSchema, type NewProduct } from "./shop";
import { toNumber } from "./reply-check";

/** Reads what Excel, Google Sheets and shop systems save: quotes, line breaks inside them, and commas, semicolons or tabs. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const separator = [",", ";", "\t"].reduce((best, mark) => (firstLine.split(mark).length > firstLine.split(best).length ? mark : best));
  const rows: string[][] = [[]];
  let cell = "";
  let isQuoted = false;
  const endCell = () => {
    rows.at(-1)?.push(cell.trim());
    cell = "";
  };
  for (let index = 0; index < source.length; index += 1) {
    const mark = source[index] ?? "";
    if (isQuoted) {
      if (mark !== '"') cell += mark;
      else if (source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else isQuoted = false;
    } else if (mark === '"' && cell.trim() === "") {
      cell = "";
      isQuoted = true;
    } else if (mark === separator) endCell();
    else if (mark === "\n") {
      endCell();
      rows.push([]);
    } else cell += mark;
  }
  endCell();
  return rows.filter((row) => row.some(Boolean));
}

const COLUMNS = {
  name: ["name", "product", "title", "product name", "tên", "tên sản phẩm", "sản phẩm"],
  price: ["price", "giá", "giá bán", "đơn giá"],
  summary: ["summary", "description", "mô tả"],
  stock: ["stock", "quantity", "in stock", "tồn kho", "số lượng"],
};

export interface ImportPlan {
  products: NewProduct[];
  /** One line per row that cannot be used, in words for the owner. */
  problems: string[];
}

/** Known columns become fields, all others become details under their own heading. */
export function readProducts(text: string): ImportPlan {
  const [headings = [], ...rows] = parseCsv(text);
  const find = (names: string[]) => headings.findIndex((heading) => names.includes(heading.toLowerCase()));
  const at = { name: find(COLUMNS.name), price: find(COLUMNS.price), summary: find(COLUMNS.summary), stock: find(COLUMNS.stock) };
  if (at.name < 0 || at.price < 0) return { products: [], problems: ["The first line needs a column called “name” and one called “price”."] };
  const known = Object.values(at);
  const products = new Map<string, NewProduct>();
  const problems: string[] = [];
  rows.forEach((row, index) => {
    const stock = (at.stock >= 0 && row[at.stock]) || "";
    const parsed = productSchema.safeParse({
      name: row[at.name] ?? "",
      price: readAmount(row[at.price] ?? ""),
      summary: (at.summary >= 0 && row[at.summary]) || "",
      stock: stock ? readAmount(stock) : null,
      details: headings.flatMap((label, column) => (label && !known.includes(column) && row[column] ? [{ label, value: row[column] }] : [])),
    });
    if (parsed.success) products.set(parsed.data.name.toLowerCase(), parsed.data);
    else problems.push(`Line ${index + 2}: ${EXPLAINED[String(parsed.error.issues[0]?.path[0])] ?? "cannot be read."}`);
  });
  if (products.size > PRODUCT_LIMIT) return { products: [], problems: [`The file has ${products.size} products. A shop can have ${PRODUCT_LIMIT}.`] };
  return { products: [...products.values()], problems };
}

const EXPLAINED: Record<string, string> = {
  name: "the name is missing or longer than 80 characters.",
  price: "the price is missing or not a number.",
  summary: "the description is longer than 300 characters.",
  stock: "the stock is not a whole number.",
  details: "a detail is longer than 120 characters, or there are more than 12.",
};

/** "2.890.000 đ", "$19.99" and "1,250" as they stand in a price list. */
function readAmount(cell: string): number | null {
  const digits = /^\D{0,5}(\d[\d.,\s]*)\D{0,5}$/.exec(cell.trim())?.[1]?.replace(/\s/g, "").replace(/[.,]$/, "");
  return digits ? toNumber(digits) : null;
}
