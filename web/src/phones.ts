// The game without a TV: the phone that creates it also plays, and has the host's buttons under its own screen.
import type { Live } from "./connection";
import { $, draw, esc, find, show, store } from "./dom";
import { Host, savedGame } from "./host";
import { renderPlayer } from "./player";
import { bindKicks, kickHTML, lockText } from "./players";
import type { State } from "./protocol";
import { bindSetup, setupHTML } from "./setup";
import { bindShare, shareHTML, siteText } from "./share";
import { isBasket, nextLabel } from "./words";

let host: Host | null = null;
export const leavePhones = (): void => host?.leave();

/** reload = the page was reloaded during a game: go straight back to it */
export function startPhones(reload: boolean): void {
  show("player");
  const saved = store.get<{ name: string }>("cc-player");
  if (reload && savedGame("phones")) return create(saved?.name ?? "", true);
  $("pBody").innerHTML = `
    <div class="pcard">
      <h2>Joc fără televizor</h2>
      <p class="mut">Creezi jocul aici și primești un cod. Ceilalți intră cu codul de pe telefoanele sau calculatoarele lor. Fiecare vede produsele și rezultatele pe ecranul lui.</p>
      <form id="cForm">
        <label for="cName">Numele tău</label><input id="cName" maxlength="16" autocomplete="nickname" value="${esc(saved?.name)}">
        <p class="small" id="cMsg"></p>
        <button style="width:100%;margin-top:6px">Creează jocul</button>
      </form>
    </div>`;
  $("cForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $<HTMLInputElement>("cName").value.trim().slice(0, 16);
    if (!name){ $("cMsg").textContent = "Scrie-ți numele."; return; }
    store.set("cc-player", { ...store.get("cc-player"), name });
    create(name, false);
  };
}

function create(name: string, resume: boolean): void {
  $("pBody").innerHTML = `<div class="pcard"><h2>Pregătim jocul…</h2></div>`;
  host = new Host("phones", name, null, render);
  void host.start(resume);
}

function render(live: Live): void {
  if (!host) return;
  const s = live.state, h = host, ctl = $("pCtl");
  if (s.phase === "lobby") $("pBody").innerHTML = "";
  else renderPlayer(live, (value) => h.send({ type: "guess", game: s.game, round: s.round, value }));
  if (draw(ctl, controlsHTML(s))){
    if (s.phase === "lobby"){
      bindShare(s.code);
      bindSetup(s, (settings) => h.send({ type: "settings", settings }));
    }
    bind("cStart", () => h.startGame());
    bind("cReveal", () => h.reveal());
    bind("cNext", () => h.next());
    bind("cLobby", () => h.send({ type: "lobby" }));
  }
  renderPlayers(s, h);
}
function bind(id: string, action: () => void): void {
  const b = find(id);
  if (b) b.onclick = action;
}

function controlsHTML(s: State): string {
  if (s.phase === "lobby") return `
        <div class="pcard lobby"><div class="cols"><div>
          <h2>Joc fără televizor</h2>
          <p class="mut">Trimite-le celorlalți linkul sau spune-le codul. Cu codul, ei deschid ${siteText()}, aleg <b>Am un cod de joc</b> și scriu codul.</p>
          <div class="pcode">${esc(s.code)}</div>
          ${shareHTML(s.code)}
          <p class="small">În joc (${s.players.length}): ${s.players.map(p => esc(p.name)).join(", ")}</p>
          </div><div>
          ${setupHTML(s)}
          <button id="cStart" style="width:100%">Începe jocul</button>
          <p class="small" style="margin-top:10px">Joci și tu de pe ecranul ăsta. Tu treci la produsul următor după fiecare dezvăluire.</p>
        </div></div></div>`;
  // the round is in the id, so each round gets fresh buttons
  const round = `<!-- ${s.game}:${s.round} -->`;
  if (s.phase === "guess") return `${round}<button id="cReveal" class="red" style="width:100%;margin-top:12px">${isBasket(s) ? "Dezvăluie totalul acum" : "Dezvăluie prețul acum"}</button>`;
  if (s.phase === "reveal") return `${round}<button id="cNext" style="width:100%;margin-top:12px">${nextLabel(s)}</button>`;
  return `${round}<button id="cStart" style="width:100%;margin-top:12px">Joc nou, aceiași jucători</button><button id="cLobby" class="ghost" style="width:100%;margin-top:10px">Schimbă setările</button>`;
}

function renderPlayers(s: State, h: Host): void {
  const el = $("pPlayers");
  if (!draw(el, `<details class="pcard" id="ctlPlayers"><summary>Jucători (${s.players.length})</summary><ul class="plist">${s.players.map(p => `<li><span>${esc(p.name)}</span>${p.id === s.you?.id ? '<span class="st">tu</span>' : kickHTML(p.id, p.name)}</li>`).join("")}</ul><button type="button" class="ghost lockBtn" id="cLock">${lockText(s.locked)}</button></details>`)) return;
  bindKicks(el, h);
  $("cLock").onclick = () => h.send({ type: "lock", locked: !s.locked });
}
