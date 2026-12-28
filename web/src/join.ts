// A player joining with a code or an invite link.
import { Connection } from "./connection";
import { $, esc, show, store } from "./dom";
import { forgetPlayerScreen, renderPlayer } from "./player";
import type { ErrorCode } from "./protocol";

/** `token` proves to the server that this is the same player, after a reload. */
interface Saved { name: string; code: string; token: string }
const me: Saved = { name: "", code: "", token: "" };
let connection: Connection | null = null;
export const leavePlayer = (): void => connection?.leave();

const REFUSED: Record<ErrorCode, string> = {
  notFound: "Nu găsim niciun joc cu codul ăsta. Verifică-l pe ecranul gazdei.",
  locked: "Gazda nu mai primește jucători noi.",
  full: "Jocul e plin.",
  removed: "Gazda te-a scos din joc.",
  badMessage: "Ceva n-a mers. Reîncarcă pagina.",
};

/** code: from an invite link. reload: the page was reloaded, so a game already joined goes on. */
export function startPlayer(code: string | null, reload: boolean): void {
  show("player");
  const saved = store.get<Saved>("cc-player") ?? {};
  me.name = saved.name ?? "";
  me.code = code ?? saved.code ?? "";
  me.token = saved.token && saved.code === me.code ? saved.token : "";
  if (reload && me.name && me.token) connect();
  else renderJoin("", !!code);
}

function renderJoin(message: string, invited: boolean): void {
  forgetPlayerScreen();
  $("pBody").innerHTML = `
    <div class="pcard">
      <h2>Intră în joc</h2>
      <p class="mut">${invited ? `Ai fost invitat în jocul <b>${esc(me.code)}</b>. Scrie-ți numele și intră.` : "Codul e afișat pe ecranul gazdei."}</p>
      <form id="pForm">
        <label for="pName">Numele tău</label><input id="pName" maxlength="16" autocomplete="nickname" value="${esc(me.name)}">
        <div${invited ? ' class="hide"' : ""}><label for="pCode">Codul jocului</label><input id="pCode" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" style="text-transform:uppercase;letter-spacing:.2em;font-weight:700" value="${esc(me.code)}"></div>
        <p class="small" id="pMsg" role="alert">${esc(message)}</p>
        <button style="width:100%;margin-top:6px">Intră</button>
      </form>
    </div>`;
  $("pForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $<HTMLInputElement>("pName").value.trim().slice(0, 16);
    const code = $<HTMLInputElement>("pCode").value.replace(/[^a-z]/gi, "").toUpperCase();
    if (!name){ $("pMsg").textContent = "Scrie-ți numele."; return; }
    if (code.length !== 4){ $("pMsg").textContent = "Codul are 4 litere."; return; }
    if (code !== me.code) me.token = "";
    me.name = name;
    me.code = code;
    connect();
  };
}

function connect(): void {
  store.set("cc-player", me);
  forgetPlayerScreen();
  $("pBody").innerHTML = `<div class="pcard"><h2>Te conectăm…</h2><p class="mut">Cod ${esc(me.code)}</p></div>`;
  const c = new Connection(me.code, {
    hello: () => ({ type: "join", name: me.name, token: me.token || null }),
    welcome: (token) => {
      me.token = token;
      store.set("cc-player", me);
    },
    state: (live) => {
      const { game, round } = live.state;
      renderPlayer(live, (value) => c.send({ type: "guess", game, round, value }));
    },
    refused: (code) => {
      if (code === "notFound") me.token = "";
      store.set("cc-player", me);
      renderJoin(REFUSED[code], false);
    },
  });
  connection = c;
}
