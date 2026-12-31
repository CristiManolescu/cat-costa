// A phone's screen: the product, the player's price and the results. Used by the players who joined,
// by the phone that runs a game without a TV, and by the solo game.
import { type Live, secondsLeft } from "./connection";
import { $, esc, find } from "./dom";
import { bindHome, closeViewer, homeHTML, homePerMeter, homeSource } from "./home";
import { badPrice, lei, money, parseEur, parseMoney, priceTag, typed } from "./money";
import type { Reveal, State } from "./protocol";
import { isBasket, isHome, isRent, nextUp, unit } from "./words";

/** Sends a price for the round on screen. */
export type SendGuess = (value: number) => void;

let screen = "", live: Live | null = null;
setInterval(countdown, 250);

/** `final` draws the end of a solo game instead of the usual standings. */
export function renderPlayer(now: Live, guess: SendGuess, final?: (s: State) => string): void {
  live = now;
  const s = now.state, body = $("pBody");
  // the lobby and the results also show things that change; the rest is drawn once per round
  const key = [s.code, s.game, s.round, s.phase].join(":") + (s.phase === "lobby" ? JSON.stringify([s.players, s.you]) : "");
  if (key !== screen){
    if (!screen.startsWith([s.code, s.game, s.round, s.phase].join(":"))) window.scrollTo(0, 0);
    screen = key;
    closeViewer();
    if (s.phase === "lobby") body.innerHTML = lobbyHTML(s);
    else if (s.phase === "guess") drawGuess(s, body, guess);
    else if (s.phase === "reveal" && s.reveal) body.innerHTML = revealHTML(s, s.reveal);
    else body.innerHTML = final ? final(s) : finalHTML(s);
  }
  countdown();
}
/** Something else was drawn over the player's screen. */
export function forgetPlayerScreen(): void { screen = ""; live = null; }

function countdown(): void {
  if (!live) return;
  const { state: s, endsAt, nextAt } = live;
  const timer = find("pT"), next = find("pNx"), answered = find("pGC");
  if (timer) timer.textContent = endsAt === null ? "" : `${secondsLeft(endsAt)} s`;
  if (next) next.textContent = nextAt === null ? "" : `${nextUp(s)} în ${secondsLeft(nextAt)} s`;
  if (answered) answered.textContent = s.screen === "phones" ? `Au trimis ${s.players.filter(p => p.answered).length} din ${s.players.length}` : "";
}

const lobbyHTML = (s: State): string => `<div class="pcard"><h2>Ești în joc, ${esc(s.you?.name)}!</h2><p class="mut">${s.screen === "phones" ? "Așteptăm să pornească jocul." : "Uită-te la ecranul gazdei. Jocul începe imediat."}</p>${s.screen === "phones" ? `<p class="small">În joc (${s.players.length}): ${s.players.map(p => esc(p.name)).join(", ")}</p>` : ""}</div>`;

function itemsHTML(s: State, r?: Reveal): string {
  const x = s.items[0];
  if (!x) return "";
  if (s.home) return homeHTML(s.home, x.name, x.size, false);
  if (!isBasket(s)) return `<div class="pprod${isHome(s) ? " cover" : ""}"><img class="ph" src="${esc(x.photo)}" alt=""><span>${x.store ? `<span class="store">${esc(x.store)}</span><br>` : ""}<b>${esc(x.name)}</b><span class="mut">${esc(x.size)}</span></span></div>`;
  return `<div class="pbasket">${s.items.map((x, i) => `<div><img src="${esc(x.photo)}" alt=""><span>${x.store ? `<small class="mut">${esc(x.store)}</small><br>` : ""}<b>${esc(x.name)}</b><span class="mut">${esc(x.size)}</span></span>${r ? `<em>${lei(r.prices[i] ?? 0)}</em>` : ""}</div>`).join("")}</div>`;
}

function drawGuess(s: State, body: HTMLElement, guess: SendGuess): void {
  const eu = isHome(s), rent = isRent(s), mine = s.you?.guess ?? null, timer = `<span class="ptimer" id="pT"></span>`;
  body.innerHTML = `
      <div class="pcard guess${eu ? " phome" : ""}">
        ${eu ? "" : timer}
        <div class="small">${unit(s)} ${s.round} din ${s.rounds}${isBasket(s) ? ". Scrie totalul." : ""}</div>
        ${itemsHTML(s)}
        <form id="pGF">
          ${eu ? `<div class="pbar"><span id="pEcho" aria-live="polite"></span>${timer}</div>` : ""}
          <div class="guessbox"><input id="pG" inputmode="decimal" autocomplete="off" placeholder="${rent ? "450" : eu ? "125.000" : "0,00"}" aria-label="${rent ? "Chiria pe lună, în euro" : eu ? "Prețul tău în euro" : isBasket(s) ? "Totalul tău în lei" : "Prețul tău în lei"}" value="${mine === null ? "" : typed(mine, s.currency)}"><span>${rent ? "€/lună" : eu ? "€" : "lei"}</span></div>
          <button style="width:100%;margin-top:12px">${mine === null ? "Trimite" : "Schimbă prețul"}</button>
        </form>
        <p class="small" id="pGC" style="margin:10px 0 0"></p>
        <div id="pSent"></div>
      </div>`;
  const input = $<HTMLInputElement>("pG"), home = body.querySelector(".home");
  // for a property the timer and the messages sit in the price bar, always in view
  const echo = (text: string, ok: boolean): void => { $("pEcho").textContent = text; $("pEcho").className = ok ? "ok" : ""; };
  const sent = (v: number): void => {
    if (eu) echo(`Ai trimis ${money(v, s.currency)}`, true);
    else $("pSent").innerHTML = `<div class="sent">Ai trimis <b>${lei(v)}</b><br><span class="small">Poți schimba până se dezvăluie prețul.</span></div>`;
  };
  if (mine !== null) sent(mine);
  // at a computer: type right away (for a property the arrow keys stay on the photos)
  if (!eu && window.matchMedia("(pointer: fine)").matches) input.focus({ preventScroll: true });
  if (home) bindHome(home, s.items[0]?.name ?? "");
  // large sums are easy to mistype: show the number as it was understood
  if (eu) input.oninput = () => { const v = parseEur(input.value, s.currency); echo(v ? `Adică ${money(v, s.currency)}` : "", false); };
  $("pGF").onsubmit = (e) => {
    e.preventDefault();
    const v = parseMoney(input.value, s.currency);
    if (v === null){
      if (eu) echo(badPrice(s.currency), false);
      else $("pSent").innerHTML = `<p class="small">${badPrice(s.currency)}</p>`;
      return;
    }
    sent(v);
    input.blur();
    guess(v);
  };
}

const myScore = (s: State): number => s.scores.find(x => x.id === s.you?.id)?.score ?? 0;
function revealHTML(s: State, r: Reveal): string {
  const mine = r.results.find(x => x.id === s.you?.id), c = s.currency;
  return `
      <div class="pcard rev">
        <div class="pnx" id="pNx"></div>
        <div class="small">${unit(s)} ${s.round} din ${s.rounds}</div>
        ${itemsHTML(s, r)}
        <div class="pricetag preal"><div class="what">${isRent(s) ? "Chiria din anunț" : r.home ? "Prețul din anunț" : isBasket(s) ? "Totalul real" : "Prețul real"}</div>${priceTag(r.price, c)}${r.home ? homePerMeter(r.home) : ""}</div>
        ${r.home ? `<p class="src">Sursa prețului: ${homeSource(r.source, r.home)}</p>` : ""}
        <div class="mine">${mine ? `<p style="margin:6px 0 14px">Tu ai zis ${money(mine.guess, c)}</p><div class="bigpts">+${mine.points}</div>${mine.fast ? `<p class="fastnote">Ai fost rapid: +${mine.fast} incluse</p>` : ""}<p class="mut" style="margin:4px 0 0">puncte în runda asta. Total: ${myScore(s)}</p>` : `<p class="mut">N-ai trimis un preț în runda asta.</p><p>Total: <b>${myScore(s)}</b> puncte</p>`}</div>
      </div>${s.screen === "phones" ? tablesHTML(s) : ""}`;
}

function finalHTML(s: State): string {
  const i = s.scores.findIndex(x => x.id === s.you?.id);
  return `
      <div class="pcard fin">
        <h2>${i === 0 ? "Ai câștigat!" : "Gata jocul!"}</h2>
        ${i >= 0 ? `<div class="bigpts">Locul ${i+1}</div><p class="mut">${myScore(s)} puncte</p>` : ""}
        <p>Precizia echipei: <b>${s.teamPrecision}%</b></p>
      </div>${s.screen === "phones" ? tablesHTML(s) : ""}`;
}

/** no TV: every phone shows the round results and standings */
function tablesHTML(s: State): string {
  const me = (id: string): string => id === s.you?.id ? ' class="me"' : "", r = s.reveal, c = s.currency;
  const round = !r ? "" : `<h3>Runda asta</h3>${r.results.length ? `<ol class="ptab">${r.results.map(x => `<li${me(x.id)}><span>${esc(x.name)}</span><span>${money(x.guess, c)}</span><b>+${x.points}</b></li>`).join("")}</ol>` : `<p class="mut">Nimeni n-a trimis un preț.</p>`}${r.team ? `<p class="small">Media echipei: ${money(r.team.average, c)}</p>` : ""}`;
  return `<div class="pcard tabs" style="margin-top:12px">${round}<h3>${s.phase === "final" ? "Clasament final" : "Clasament"}</h3><ol class="ptab">${s.scores.map(x => `<li${me(x.id)}><span>${esc(x.name)}</span><span></span><b>${x.score} p</b></li>`).join("")}</ol></div>`;
}
