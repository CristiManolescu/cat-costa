import { describe, expect, test } from "vitest";
import { eur, lei, money, parseEur, parseLei, typed } from "../src/money";

describe("lei", () => {
  test.each([
    ["12,50", 12.5], ["12.50", 12.5], ["1.234,50", 1234.5], [" 7 lei ", 7], [",5", 0.5], ["99999,99", 99999.99],
  ])("%s", (text, value) => expect(parseLei(text)).toBe(value));
  test.each(["", "0", "abc", "-5", "1,2,3", "100000", "12,50 €"])("refuses %s", (text) => expect(parseLei(text)).toBeNull());
  test("is written the Romanian way", () => expect(lei(1234.5)).toBe("1.234,50 lei"));
});

describe("euro", () => {
  test.each([
    ["125000", 125000], ["125.000", 125000], ["125 000 €", 125000], ["125k", 125000], ["125 mii", 125000], ["1,5k", 1500], ["125.000,00", 125000],
  ])("%s", (text, value) => expect(parseEur(text, "eur")).toBe(value));
  test.each(["", "125", "abc", "100000000"])("refuses %s", (text) => expect(parseEur(text, "eur")).toBeNull());
  test("is written the Romanian way", () => expect(eur(139000)).toBe("139.000 €"));
});

describe("rent, in euros a month", () => {
  test.each([["450", 450], ["1.200 €", 1200], ["50", 50], ["1,5k", 1500]])("%s", (text, value) => expect(parseEur(text, "rent")).toBe(value));
  test.each(["", "49", "abc"])("refuses %s", (text) => expect(parseEur(text, "rent")).toBeNull());
  test("is written with the month", () => expect(money(1200, "rent")).toBe("1.200 € pe lună"));
});

test("a price can be typed back as it is shown", () => {
  expect(parseLei(typed(12.5, "lei"))).toBe(12.5);
  expect(parseEur(typed(139000, "eur"), "eur")).toBe(139000);
});
