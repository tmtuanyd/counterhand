import { describe, expect, it } from "vitest";
import { parseCsv, readProducts } from "./csv";

describe("CSV files", () => {
  it("reads quotes, commas and line breaks inside cells", () => {
    expect(parseCsv('\uFEFFname,note\r\n"Bowl, blue","He said ""nice""\nand left"\r\n\r\nCup,\r\n')).toEqual([
      ["name", "note"],
      ["Bowl, blue", 'He said "nice"\nand left'],
      ["Cup", ""],
    ]);
  });

  it.each([";", "\t"])("finds out that %j separates the cells", (mark) => {
    expect(parseCsv(["name", "price"].join(mark) + "\n" + ["A, B", "1,50"].join(mark))).toEqual([["name", "price"], ["A, B", "1,50"]]);
  });
});

describe("products from a file", () => {
  it("turns unknown columns into details, and leaves empty cells out", () => {
    expect(readProducts("Tên sản phẩm;Giá bán;Mô tả;Tồn kho;Màu;Size\nBát xanh;250.000đ;Làm tay;12;Xanh;\nCốc;1.250.000;;;;M").products).toEqual([
      { name: "Bát xanh", price: 250_000, summary: "Làm tay", stock: 12, details: [{ label: "Màu", value: "Xanh" }] },
      { name: "Cốc", price: 1_250_000, summary: "", stock: null, details: [{ label: "Size", value: "M" }] },
    ]);
  });

  it.each([
    ["$19.99", 19.99],
    ["1,250", 1250],
    ["€ 1.299,50", 1299.5],
    ["80 AUD", 80],
  ])("reads the price %j", (cell, price) => {
    expect(readProducts(`name,price\nA,"${cell}"`).products[0]?.price).toBe(price);
  });

  it("names the lines it cannot use and keeps the others", () => {
    const { products, problems } = readProducts("name,price,stock\nA,10,\n,5,\nB,ask us,\nC,5,1.5\nD,0,\nE,from 5 to 9,");
    expect(products.map(({ name }) => name)).toEqual(["A"]);
    expect(problems.map((problem) => problem.split(":")[0])).toEqual(["Line 3", "Line 4", "Line 5", "Line 6", "Line 7"]);
  });

  it("asks for the two columns it needs", () => {
    expect(readProducts("title,cost\nA,1").problems[0]).toContain("“price”");
    expect(readProducts("").products).toEqual([]);
  });

  it("takes the last line when a name comes twice", () => {
    expect(readProducts("name,price\nBowl,1\nbowl,2").products).toMatchObject([{ price: 2 }]);
  });
});
