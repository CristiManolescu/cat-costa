// Solo game: one player, 5 or 10 questions, no code to share and nobody to wait for.
import type { Live } from "./connection";
import { $, draw, esc, find, show, store } from "./dom";
import { Host } from "./host";
import { money } from "./money";
import { renderPlayer } from "./player";
import type { Settings, State } from "./protocol";
import { bindSetup, setupHTML } from "./setup";
import { isRent, nextLabel } from "./words";

let host: Host;
export const leaveSolo = (): void => host.leave();

/** reload = the page was reloaded during a game: go on from the same question */
export function startSolo(reload: boolean): void {
  show("player");
  $("pBody").innerHTML = `<div class="pcard"><h2>Pregătim jocul…</h2></div>`;
  // keep the choices from last time
  const last = store.get<Settings>("cc-solo-settings");
  host = new Host("solo", "Tu", isSettings(last) ? last : null, render);
  void host.start(reload);
}
const isSettings = (s: Partial<Settings> | null): s is Settings =>
  !!s && typeof s.category === "string" && typeof s.mode === "string" && Array.isArray(s.chains) && typeof s.rounds === "number" && typeof s.timer === "number";

function render(live: Live): void {
  const s = live.state;
  store.set("cc-solo-settings", s.settings);
  if (s.phase === "lobby") $("pBody").innerHTML = "";
  else renderPlayer(live, (value) => host.send({ type: "guess", game: s.game, round: s.round, value }), finalHTML);
  if (!draw($("pCtl"), controlsHTML(s))) return;
  if (s.phase === "lobby") bindSetup(s, (settings) => host.send({ type: "settings", settings }));
  const on = (id: string, action: () => void): void => { const b = find(id); if (b) b.onclick = action; };
  on("cStart", () => host.startGame());
  on("cReveal", () => host.reveal());
  on("cNext", () => host.next());
  on("cLobby", () => host.send({ type: "lobby" }));
  find("cNext")?.focus({ preventScroll: true });   // Enter goes on
}

function controlsHTML(s: State): string {
  if (s.phase === "lobby") return `
  <div class="pcard">
    <h2>Joc de unul singur</h2>
    <p class="mut">Ghicești singur, în ritmul tău. După fiecare răspuns vezi imediat prețul real.</p>
    ${setupHTML(s)}
    <button id="cStart" style="width:100%">Începe jocul</button>
    <p class="small" style="margin:12px 0 0">Punctaj: până la 100 de puncte după cât de aproape ești, +50 dacă nimerești la 2% de prețul real.</p>
  </div>`;
  const round = `<!-- ${s.game}:${s.round} -->`;
  if (s.phase === "guess") return `${round}<button id="cReveal" class="ghost" style="width:100%;margin-top:12px">Nu știu, arată prețul</button>`;
  if (s.phase === "reveal") return `${round}<button id="cNext" style="width:100%;margin-top:12px">${nextLabel(s)}</button>`;
  return `${round}<button id="cStart" style="width:100%;margin-top:12px">Joacă din nou</button><button id="cLobby" class="ghost" style="width:100%;margin-top:10px">Schimbă setările</button>`;
}

/** the best score is kept separately for each kind of game, on this device only */
function saveBest(s: State, score: number): number {
  const key = [s.settings.category, isRent(s) ? "rent" : s.settings.mode, s.rounds].join(":"), all = store.get<Record<string, number>>("cc-best") ?? {};
  const before = Number(all[key]) || 0;
  if (score > before) store.set("cc-best", { ...all, [key]: score });
  return before;
}

function finalHTML(s: State): string {
  const h = s.history, c = s.currency, score = h.reduce((t, r) => t + r.points, 0), before = saveBest(s, score);
  const precision = Math.round(h.reduce((t, r) => t + r.precision, 0) / (h.length || 1));
  const best = score <= before ? `Recordul tău: <b>${before} p</b>` : before ? `<b>Record nou!</b> Înainte aveai ${before} p.` : "Ăsta e primul tău record la jocul ăsta.";
  return `
    <div class="pcard fin">
      <h2>Gata jocul!</h2>
      <div class="bigpts">${score} p</div>
      <p class="mut" style="margin:4px 0 14px">din ${h.length * 150} posibile</p>
      <p style="margin:0">Precizie medie: <b>${precision}%</b></p>
      <p style="margin:4px 0 0">${best}</p>
    </div>
    <div class="recapbox"><h3>Răspunsurile tale</h3>
    <div class="bprices recap">${h.map(r => `<div><img src="${esc(r.items[0]?.photo)}" alt=""><span>${esc(r.items.length > 1 ? `Coș de ${r.items.length} produse` : r.items[0]?.name)}<small>${r.guess !== null ? `Ai zis ${money(r.guess, c)}, costă ${money(r.price, c)}` : `Fără răspuns, costă ${money(r.price, c)}`}</small></span><b>+${r.points}</b></div>`).join("")}</div></div>`;
}
