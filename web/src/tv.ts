// The TV: everyone watches this screen and answers on their phone.
import { type Live, secondsLeft } from "./connection";
import { $, draw, esc, find, show } from "./dom";
import { bindHome, closeViewer, homeHTML, homePerMeter, homeSource } from "./home";
import { Host } from "./host";
import { isEur, lei, money, parseMoney, priceTag, typed } from "./money";
import { bindKicks, kickHTML, lockText } from "./players";
import type { Item, Reveal, State } from "./protocol";
import { bindSetup, setupHTML } from "./setup";
import { bindShare, shareHTML, siteText } from "./share";
import { isBasket, isHome, isRent, nextLabel, unit } from "./words";

let host: Host;
let screen = "";             // what is drawn: redrawn only when the round moves on
let sureWithoutPlayers = false;

export function startTv(): void {
  show("host");
  host = new Host("tv", null, null, render);
  const add = (): void => {
    const input = $<HTMLInputElement>("hManName"), name = input.value.trim().slice(0, 16);
    if (name) host.send({ type: "addManual", name });
    input.value = "";
  };
  $("hManAdd").onclick = add;
  $("hManName").onkeydown = (e) => { if (e.key === "Enter") add(); };
  $("hFull").onclick = () => { document.documentElement.requestFullscreen?.().catch(() => { /* not allowed here */ }); };
  setInterval(countdown, 250);
  void host.start(true);
}
export const leaveTv = (): void => host.leave();

function render({ state: s }: Live): void {
  $("hCode").textContent = s.code;
  const main = $("hMain"), now = `${s.phase}:${s.game}:${s.round}`;
  if (s.phase === "lobby"){
    closeViewer();
    if (draw(main, lobbyHTML(s))) bindLobby(s);
  } else if (now !== screen){
    closeViewer();
    if (s.phase === "guess"){
      draw(main, guessHTML(s));
      const home = main.querySelector(".home");
      if (home) bindHome(home, s.items[0]?.name ?? "");
      $("hReveal").onclick = reveal;
    } else if (s.phase === "reveal" && s.reveal){
      draw(main, revealHTML(s, s.reveal));
      $("hNext").onclick = () => host.next();
    } else {
      draw(main, finalHTML(s));
      $("hAgain").onclick = () => host.startGame();
      $("hLobby").onclick = () => host.send({ type: "lobby" });
    }
  }
  screen = now;
  renderSide(s);
  countdown();
}

function countdown(): void {
  const live = host.live;
  if (!live) return;
  const timer = find("hTimer"), next = find("hNext");
  if (timer && live.endsAt !== null){
    const left = secondsLeft(live.endsAt);
    timer.textContent = String(left);
    timer.classList.toggle("low", left <= 5);
  }
  if (next) next.textContent = nextLabel(live.state) + (live.nextAt === null ? "" : ` (${secondsLeft(live.nextAt)})`);
}

const lobbyHTML = (s: State): string => `
      <div class="howto">
        ${shareHTML(s.code)}
        <h2>Intrați în joc</h2>
        <ol>
          <li>Scanați codul QR sau deschideți linkul primit. Altfel, deschideți ${siteText()} pe telefon și alegeți <b>Am un cod de joc</b>.</li>
          <li>Scrieți-vă numele și, dacă nu e deja completat, codul <b>${esc(s.code)}</b>.</li>
          <li>${isHome(s) ? `Uitați-vă la poze și la detalii, apoi scrieți ${isRent(s) ? "chiria pe lună" : "prețul cerut"}, în <b>euro</b>.` : s.settings.mode === "basket" ? "La fiecare coș, scrieți <b>totalul</b> în lei pentru toate produsele din el." : "La fiecare produs, scrieți prețul în lei."} Cine e mai aproape ia mai multe puncte.</li>
        </ol>
      </div>
${setupHTML(s)}
      <div class="actions"><button id="hStart">Începe jocul</button></div>
      <p class="small">Punctaj: până la 100 de puncte după cât de aproape ești, +25 pentru cel mai apropiat, +50 dacă nimerești la 2% de prețul real. Dacă mai mulți dau același preț, cel mai rapid ia +20 și al doilea +10. Media tuturor e ghicitul echipei.</p>`;
function bindLobby(s: State): void {
  bindShare(s.code);
  bindSetup(s, (settings) => host.send({ type: "settings", settings }));
  $("hStart").onclick = () => {
    if (!host.live?.state.players.length && !sureWithoutPlayers){
      sureWithoutPlayers = true;
      $("hStart").textContent = "Nu e niciun jucător. Începe oricum";
      return;
    }
    host.startGame();
  };
}

const store = (x: Item): string => x.store ? `<span class="store">${esc(x.store)}</span>` : "";
function guessHTML(s: State): string {
  const x = s.items[0], basket = isBasket(s);
  if (!x) return "";
  const body = s.home
    ? homeHTML(s.home, x.name, x.size, true)
    : basket
    ? `<div class="basket">${s.items.map(x => `<div class="bitem"><img src="${esc(x.photo)}" alt="${esc(x.name)}">${store(x)}<b>${esc(x.name)}</b><span class="sz">${esc(x.size)}</span></div>`).join("")}</div>`
    : `<div class="prod"><img class="ph" src="${esc(x.photo)}" alt="${esc(x.name)}"><div>${store(x)}<h2>${esc(x.name)}</h2><div class="sz">${esc(x.size)}</div></div></div>`;
  const btn = `<button id="hReveal" class="red">${basket ? "Dezvăluie totalul" : "Dezvăluie prețul"}</button>`;   // for a property: on top, as the card is tall
  return `
      <div class="rnd"><span class="lbl">${unit(s)} ${s.round} din ${s.rounds}${basket ? `, ${s.items.length} produse. Ghiciți totalul.` : ""}</span>${s.home ? btn : ""}<span class="timer" id="hTimer"></span></div>
      ${body}
      ${s.home ? "" : `<div class="actions">${btn}</div>`}`;
}

function revealHTML(s: State, r: Reveal): string {
  const x = s.items[0], c = s.currency, basket = isBasket(s);
  if (!x) return "";
  const max = Math.max(r.price * 2, ...r.results.map(g => g.guess)) * 1.08;
  const pos = (v: number): number => Math.min(100, v / max * 100);
  // same price = one marker with all names; nearby markers are lifted onto different rows
  const names = new Map<number, string[]>();
  for (const g of r.results) names.set(g.guess, [...(names.get(g.guess) ?? []), g.name]);
  let last = -100, lift = 0;
  const marks = [...names].sort((a, b) => a[0] - b[0]).map(([guess, who]) => {
    const at = pos(guess);
    lift = at - last < 14 ? (lift + 1) % 3 : 0;
    last = at;
    return `<div class="mk" style="left:${at}%;top:${-lift*22}px">${esc(who.join(", "))}<i style="height:${40 + lift*22}px"></i></div>`;
  }).join("");
  const what = (x: Item): string => `${esc(x.name)}, ${esc(x.size)}${x.store ? `, ${esc(x.store)}` : ""}`;
  return `
      <div class="rnd"><span class="lbl">${unit(s)} ${s.round} din ${s.rounds}${basket ? ": totalul coșului" : `: ${esc(x.name)}, ${esc(x.size)}`}</span></div>
      <div class="reveal">
        <div>
          <div class="scale" aria-hidden="true"><div class="axis"></div>${marks}<div class="mk real" style="left:${pos(r.price)}%"><i></i>${money(r.price, c)}</div></div>
        </div>
        <div class="pricetag">${basket ? `<div class="what">Totalul celor ${s.items.length} produse</div>` : `<img class="tagimg${r.home ? " cover" : ""}" src="${esc(x.photo)}" alt=""><div class="what">${what(x)}</div>`}${priceTag(r.price, c)}${r.home ? homePerMeter(r.home) : ""}</div>
      </div>
      <div class="res">${r.results.map((g, i) => `<div class="row"><b>${i+1}</b><span>${esc(g.name)}${g.exact ? '<span class="badge">Fix!</span>' : ""}${g.fast ? `<span class="badge fast">Rapid +${g.fast}</span>` : ""}</span><span>${money(g.guess, c)}</span><span class="pts">+${g.points}</span></div>`).join("") || `<p class="mut">Nimeni n-a trimis un preț în runda asta.</p>`}</div>
      ${r.team ? `<div class="team">Media tuturor: <b>${money(r.team.average, c)}</b>, adică ${r.team.points} puncte de precizie pentru echipă.</div>` : ""}
      ${basket ? `<div class="bprices">${s.items.map((x, i) => `<div><img src="${esc(x.photo)}" alt=""><span>${what(x)}</span><b>${lei(r.prices[i] ?? 0)}</b></div>`).join("")}</div>` : ""}
      <div class="src">Sursa ${basket ? "prețurilor" : "prețului"}: ${r.home ? homeSource(r.source, r.home) : esc(r.source)}</div>
      <div class="actions"><button id="hNext"></button></div>`;
}

const finalHTML = (s: State): string => `
      <div class="final"><h2>${s.scores[0] ? `${esc(s.scores[0].name)} a câștigat!` : "Gata jocul!"}</h2></div>
      <div class="podium res">${s.scores.map((r, i) => `<div class="row"><b>${i+1}</b><span>${esc(r.name)}</span><span></span><span class="pts">${r.score} p</span></div>`).join("")}</div>
      <div class="team">Echipa a avut o precizie medie de ${s.teamPrecision}% (media ghicirilor față de prețul real).</div>
      <div class="actions"><button id="hAgain">Joc nou, aceiași jucători</button><button class="ghost" id="hLobby">Înapoi la start</button></div>`;

// ---------- the side panel: who is in, who has answered, the standings ----------

const fieldId = (s: State, id: string): string => `mg-${id}-${s.game}-${s.round}`;

function renderSide(s: State): void {
  const list = [...s.players].sort((a, b) => a.name.localeCompare(b.name, "ro"));
  const guessing = s.phase === "guess";
  const rows = list.map(p => {
    if (guessing && p.manual) return `<li>${esc(p.name)} <input id="${esc(fieldId(s, p.id))}" inputmode="decimal" autocomplete="off" placeholder="${isEur(s.currency) ? "€" : "lei"}" aria-label="Ghicitul lui ${esc(p.name)}"></li>`;
    const text = !guessing ? (p.manual ? "fără telefon" : "pe telefon") : p.answered ? "a introdus răspunsul" : "se gândește…";
    return `<li><span>${esc(p.name)}</span><span class="st${guessing && p.answered ? " done" : ""}">${text}</span>${guessing ? "" : kickHTML(p.id, p.name)}</li>`;
  });
  const el = $("hPlayers");
  if (draw(el, rows.join("") || `<li class="mut" style="font-weight:400">Încă nu a intrat nimeni.</li>`)){
    bindKicks(el, host);
    for (const p of s.players){
      const field = guessing && p.manual ? find<HTMLInputElement>(fieldId(s, p.id)) : null;
      if (!field) continue;
      // after a reload of the TV, what was typed comes back from the server
      if (!field.value && p.guess !== null) field.value = typed(p.guess, s.currency);
      field.oninput = () => sendTyped(s, p.id, field);
    }
  }
  $("hSideTitle").textContent = `Jucători (${list.length})`;
  const scores = s.phase === "lobby" ? [] : s.scores;
  $("hScoreBox").classList.toggle("hide", !scores.length);
  draw($("hScore"), scores.map((r, i) => `<li><span><span class="rk">${i+1}.</span>${esc(r.name)}</span><span class="pts">${r.score} p</span></li>`).join(""));
  $("hLock").textContent = lockText(s.locked);
  $("hLock").onclick = () => host.send({ type: "lock", locked: !s.locked });
}

function sendTyped(s: State, id: string, field: HTMLInputElement): void {
  host.send({ type: "manualGuess", game: s.game, round: s.round, id, value: parseMoney(field.value, s.currency) });
}
const reveal = (): void => host.reveal();
