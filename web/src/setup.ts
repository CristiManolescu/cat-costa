// The choices before a game, the same for all three kinds of game.
import { $, esc, find } from "./dom";
import type { Category, Choices, Deal, Mode, Settings, State } from "./protocol";
import { de } from "./words";

const options = <T extends string | number>(list: readonly (readonly [T, string])[], chosen: T): string =>
  list.map(([v, text]) => `<option ${v === chosen ? "selected" : ""} value="${v}">${text}</option>`).join("");
const CATEGORIES: [Category, string][] = [["super", "Supermarket"], ["fast", "Fast-food"], ["home", "Imobiliare (în lucru)"]];
const MODES: [Mode, string][] = [["single", "Produs individual"], ["basket", "Coș de 4–5 produse (ghicești totalul)"]];
const TIMERS: [number, string][] = [[20, "20 secunde"], [30, "30 secunde"], [45, "45 secunde"], [60, "60 secunde"], [90, "90 secunde"], [120, "2 minute"], [0, "Fără limită"]];

export function setupHTML(s: State): string {
  const { settings: set, choices } = s;
  if (!choices) return "";
  const home = set.category === "home", solo = s.screen === "solo";
  const rounds = (solo ? [5, 10] : [5, 10, 15, 20, 30]).map((v) => [v, String(v)] as const);
  return `
      <div class="setup">
        <div><label for="sC">Categorie${home ? '<span class="badge wip">În lucru</span>' : ""}</label><select id="sC">${options(CATEGORIES, set.category)}</select></div>
        ${set.category === "fast" ? chainsHTML(set, choices) : ""}
        ${home ? dealHTML(set, choices) : ""}
        ${set.category === "super" ? `<div><label for="sM">Mod de joc</label><select id="sM">${options(MODES, set.mode)}</select></div>` : ""}
        <div><label for="sN">${solo ? "Întrebări" : "Runde"}</label><select id="sN">${options(rounds, set.rounds)}</select></div>
        <div><label for="sT">${home ? "Timp pe proprietate" : "Timp pe produs"}</label><select id="sT">${options(TIMERS, set.timer)}</select></div>
      </div>${home ? homeNote(set, choices) : ""}`;
}
/** renting can be chosen once there is a listing */
const dealHTML = (set: Settings, { rentals }: Choices): string =>
  `<div><label for="sD">Tip</label><select id="sD"><option ${set.deal === "buy" ? "selected" : ""} value="buy">De cumpărat</option><option ${set.deal === "rent" ? "selected" : ""} value="rent" ${rentals ? "" : "disabled"}>De închiriat${rentals ? "" : " (în curând)"}</option></select></div>`;
function chainsHTML(set: Settings, choices: Choices): string {
  const text = set.chains.length ? set.chains.join(", ") : "Toate lanțurile";
  const row = (value: string, label: string, on: boolean, i: number): string =>
    `<label class="ddi"><input type="checkbox" id="ch${i}" data-chain="${esc(value)}" ${on ? "checked" : ""}>${esc(label)}</label>`;
  return `<div><label id="ddLbl">Restaurante</label><details class="dd" id="dd"><summary aria-labelledby="ddLbl"><span>${esc(text)}</span></summary><div class="ddlist">${row("", "Toate lanțurile", !set.chains.length, 0)}${choices.chains.map((c, i) => row(c, c, set.chains.includes(c), i + 1)).join("")}</div></details></div>`;
}
/** how many properties there are, and a clear warning while they are only examples */
function homeNote({ deal }: Settings, { homes, rentals, exampleHomes }: Choices): string {
  const rent = deal === "rent", n = rent ? rentals : homes;
  return `<p class="small hnote">${exampleHomes && !rent
    ? `<b>Deocamdată sunt doar ${n} proprietăți de exemplu, cu prețuri inventate.</b>`
    : `${n === 1 ? "E o singură proprietate" : `Sunt ${n}${de(n)} proprietăți`}, deci cel mult ${n === 1 ? "o rundă" : `${n}${de(n)} runde`}.`} ${rent ? "Chiria se ghicește în euro pe lună." : "Prețurile se ghicesc în euro."}</p>`;
}

/** The server checks each change and sends the settings back; then the choices are drawn again. */
export function bindSetup(s: State, change: (settings: Settings) => void): void {
  const set = (part: Partial<Settings>): void => change({ ...s.settings, ...part });
  $<HTMLSelectElement>("sC").onchange = (e) => set({ category: valueOf(e) as Category, mode: "single", chains: [] });
  const mode = find<HTMLSelectElement>("sM");
  if (mode) mode.onchange = (e) => set({ mode: valueOf(e) as Mode });
  const deal = find<HTMLSelectElement>("sD");
  if (deal) deal.onchange = (e) => set({ deal: valueOf(e) as Deal });
  $<HTMLSelectElement>("sN").onchange = (e) => set({ rounds: Number(valueOf(e)) });
  $<HTMLSelectElement>("sT").onchange = (e) => set({ timer: Number(valueOf(e)) });
  for (const box of document.querySelectorAll<HTMLInputElement>("input[data-chain]")) {
    box.onchange = () => {
      const chain = box.dataset.chain ?? "", others = s.settings.chains.filter((c) => c !== chain);
      set({ chains: !chain ? [] : box.checked ? [...others, chain] : others });
    };
  }
}
const valueOf = (e: Event): string => (e.target as HTMLSelectElement).value;

// close the restaurant dropdown when tapping outside it
document.addEventListener("click", (e) => {
  const d = find<HTMLDetailsElement>("dd");
  if (d?.open && e.target instanceof Node && !d.contains(e.target)) d.open = false;
});
