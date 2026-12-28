// Prices: how they are written on screen and how people type them.
import type { Currency } from "./protocol";

/** price as a shelf label: big lei, raised bani, small "lei" */
function leiTag(v: number): string {
  const [whole, bani] = v.toFixed(2).split(".");
  return `<span class="pr">${Number(whole).toLocaleString("ro-RO")}<sup>,${bani}</sup><small>lei</small></span>`;
}
export const lei = (v: number): string => v.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " lei";
// properties are priced in whole euros
export const eur = (v: number): string => Math.round(v).toLocaleString("ro-RO") + " €";
export const money = (v: number, c: Currency): string => (c === "eur" ? eur(v) : lei(v));
export const priceTag = (v: number, c: Currency): string =>
  c === "eur" ? `<span class="pr eur">${Math.round(v).toLocaleString("ro-RO")}<small>€</small></span>` : leiTag(v);

/** "12,50", "12.50" and "1.234,50" (dots are thousands separators when there is a comma) */
export function parseLei(text: string): number | null {
  let s = text.replace(/\s|lei/gi, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const v = /^(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(parseFloat(s) * 100) / 100 : NaN;
  return v > 0 && v < 100000 ? v : null;
}
/** "125000", "125.000", "125 000 €", "125k" or "125 mii"; under 1.000 it's surely unfinished */
export function parseEur(text: string): number | null {
  const m = /^(\d[\d.,]*?)(k|mii)?$/.exec(text.toLowerCase().replace(/€|euro?|\s/g, ""));
  if (!m?.[1]) return null;
  const v = m[2] ? parseFloat(m[1].replace(",", ".")) * 1000 : parseInt(m[1].replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, ""), 10);
  return v >= 1000 && v < 1e8 ? Math.round(v) : null;
}
export const parseMoney = (text: string, c: Currency): number | null => (c === "eur" ? parseEur(text) : parseLei(text));
export const badPrice = (c: Currency): string =>
  c === "eur" ? "Scrie prețul întreg în euro, de exemplu 125.000." : "Scrie un preț, de exemplu 12,50.";
/** a price as it would be typed */
export const typed = (v: number, c: Currency): string => (c === "eur" ? v.toLocaleString("ro-RO") : String(v).replace(".", ","));
