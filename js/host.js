// Host: the TV screen, and the phone that runs a no-TV game.
function show(v){ for (const id of ["home","host","player"]) $(id).classList.toggle("hide", id !== v); }

// ================= HOST (TV) =================
let G = null, hRoom = null, live = {}, lastLeft = -1, lastNx = -1, tick = null;
// after a reveal, go to the next product on our own if the host doesn't press the button
const AUTO_NEXT = 15000;
const nextLabel = () => G.r >= G.n ? (SOLO ? "Vezi rezultatul" : "Vezi clasamentul") : G.cat === "home" ? "Următoarea proprietate" : (G.mode === "basket" ? "Următorul coș" : "Următorul produs");
const nextLeft = () => Math.max(0, Math.ceil(((G.nextAt || 0) - Date.now())/1000));
// PHONE = no-TV game: the phone that creates the game runs it and also plays
let PHONE = false, SELF = {g:null, r:null, v:null};
// SOLO = one player alone (js/solo.js): PHONE without the connection and the other players
let SOLO = false;
// alone, you go on when you want; with others, the game goes on by itself
const autoNext = () => SOLO ? 0 : Date.now() + AUTO_NEXT;
const nextBtn = () => nextLabel() + (G.nextAt ? ` (${nextLeft()})` : "");
const saveG = () => { G.at = Date.now(); store.set(SOLO ? "cc-solo" : PHONE ? "cc-phost" : "cc-host", G); };
// Continue the saved game after a reload, unless it is old or uses products no longer in the catalog.
const SAVED_MAX = 6*3600*1000;
const canResume = s => !!(s && s.v === 2 && s.code && Array.isArray(s.deck) && s.deck.every(b => b.every(k => PBY[k])) && !(Date.now() - s.at > SAVED_MAX));
function loadG(){
  const s = store.get(PHONE ? "cc-phost" : "cc-host");
  const g = canResume(s) ? s : newGame();
  if (!g.mode) g.mode = "single";
  if (!g.manual || PHONE) g.manual = [];
  if (g.ph === "reveal") g.nextAt = Date.now() + AUTO_NEXT;
  return g;
}
// Keep the screen on while hosting: if the device sleeps, the game stops for everyone.
let wake = null;
async function keepAwake(){
  if (!G || wake || document.visibilityState !== "visible" || !navigator.wakeLock) return;
  try { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } catch(e){}
}
document.addEventListener("visibilitychange", keepAwake);
// properties are guessed in euros, everything else in lei
// (a rent: in euros a month). Older saved games have no G.deal: they are for sale.
const renting = () => G.cat === "home" && G.deal === "rent" && RENT_ON.length > 0;
const cy = () => renting() ? "rent" : G.cat === "home" ? "eur" : "lei";

function newGame(code){
  return {v:2, id: rid(6), code: code || rid(4), ph:"lobby", cat:"super", mode:"single", deal:"buy", r:0, n:10, want:10, timer:30, st:"all", deck:[], end:0,
    scores:{}, manual:[], guesses:{}, gtime:{}, res:null, team:0, teamN:0};
}
// a round = list of products; single mode has one product, basket mode 4-5. Round price = the sum.
function cur(){
  const items = (G.deck[G.r-1] || []).map(k => PBY[k]).filter(Boolean);
  const p = Math.round(items.reduce((t, x) => t + x.p, 0) * 100) / 100;
  return {items, p, basket: items.length > 1, home: !!(items[0] && items[0].re)};
}
const unit = () => G.cat === "home" ? "Proprietatea" : G.mode === "basket" ? "Coșul" : "Produsul";

function players(){
  const list = [];
  for (const pid in live) list.push({pid, name: live[pid].name, live:true});
  for (const m of G.manual) list.push({pid:m.pid, name:m.name, live:false});
  return list;
}

function collect(){
  if (G.ph !== "guess") return;
  for (const pid in live){
    const p = live[pid];
    if (p.g === G.id && p.r === G.r && typeof p.v === "number" && p.v >= 0.01 && p.v < (isEur(cy()) ? 1e8 : 100000)){   // same limits as parseEur and parseLei
      const v = Math.round(p.v*100)/100;
      if (!G.gtime) G.gtime = {};
      if (G.guesses[pid] !== v) G.gtime[pid] = Date.now();   // time of the last price change
      G.guesses[pid] = v;
    }
  }
}

function hostState(){
  const s = {id:G.id, ph:G.ph, r:G.r, n:G.n};
  if (G.ph === "guess" || G.ph === "reveal"){ const c = cur(); s.b = c.items.map(x => [x.i, x.n.slice(0,60), x.s, x.ff ? x.st : "", PIC(x.i)]); }
  if (isEur(cy())) s.u = cy();
  if (cur().home){ if (G.ph === "guess") s.h = homeState(cur().items[0]); if (G.ph === "reveal") s.h = homeReveal(cur().items[0]); }
  if (G.ph === "guess") s.left = G.timer ? Math.max(0, Math.ceil((G.end - Date.now())/1000)) : -1;
  if (G.ph === "reveal"){ s.nx = G.nextAt ? nextLeft() : -1; s.price = cur().p; s.bp = cur().items.map(x => x.p); s.res = G.res.rows.map(x => [x.pid, x.name.slice(0,16), x.g, x.pts, x.fast || 0]); s.team = G.res.team; }
  if (G.ph === "final" || G.ph === "reveal") s.sc = ranking().slice(0,20).map(x => [x.pid, x.name.slice(0,16), x.score]);
  if (G.ph === "final") s.tp = G.teamN ? Math.round(G.team / G.teamN) : 0;
  if (PHONE && !SOLO){
    s.nt = 1;   // no TV: phones show everything
    s.pl = players().map(p => p.name.slice(0,16)).slice(0,30);
    if (G.ph === "guess") s.gc = [Object.keys(G.guesses).length, players().length];
  }
  if (KEYS) s.k = KEYS.k;   // phones encrypt their guesses with this key
  return s;
}
// Every message to the phones is signed, so nobody else can pose as the host.
let KEYS = null, pubSeq = 0;
function publish(){
  saveG();
  const s = hostState();
  if (PHONE) phoneRender(s);
  if (!hRoom || !KEYS) return;
  s.q = Date.now();
  const sj = JSON.stringify(s), my = ++pubSeq;
  KEYS.sign(sj).then(sig => { if (my === pubSeq) return hRoom.presence({role:"host", sj, sig, spk: KEYS.spk}); }).catch(()=>{});
}

// A player's message: encrypted for this host, from the player who first used this id.
const PID_RE = /^p[A-Za-z]{8}$/;
const MAX_PLAYERS = 50, SILENT = 25000;
// newest[pid] = a player's last valid message: n = its number, at = when it was last received, bye = goodbye secret
const opened = new Map(), newest = {};
const isHere = p => !!p && !p.gone && Date.now() - p.at <= SILENT;
async function openGuess(pr, at){
  if (!KEYS || typeof pr.pid !== "string" || !PID_RE.test(pr.pid) || typeof pr.pk !== "string" || typeof pr.iv !== "string" || typeof pr.ct !== "string" || pr.ct.length > 3000) return null;
  if (!opened.has(pr.ct)){
    if (opened.size > 1000) opened.clear();
    opened.set(pr.ct, KEYS.open(pr.pk, pr.iv, pr.ct).catch(() => null));
  }
  const d = await opened.get(pr.ct);
  if (!d || typeof d !== "object" || d.pid !== pr.pid || typeof d.t !== "string" || typeof d.n !== "number") return null;
  if (!G.tok) G.tok = {};
  // a limit on players, so nobody can fill the game with made-up ones; those already playing can always come back
  if (!isHere(newest[pr.pid]) && !G.scores[pr.pid] && Object.keys(newest).filter(k => isHere(newest[k])).length >= MAX_PLAYERS) return null;
  if (!G.tok[pr.pid]){
    if (Object.keys(G.tok).length >= 500) return null;
    G.tok[pr.pid] = d.t; saveG();
  }
  if (G.tok[pr.pid] !== d.t) return null;              // someone else trying to use this player's id
  // a replayed older message must not undo a newer one
  const old = newest[pr.pid];
  if (old && old.n >= d.n){ if (old.n === d.n) old.at = Math.max(old.at, at); return old.live; }
  const live = {name: cleanName(d.name), g: d.g, r: d.r, v: d.v};
  newest[pr.pid] = {n: d.n, at, bye: typeof d.b === "string" ? d.b : "", live};
  return live;
}
// Names: no invisible or text-direction characters, which could make one name look like another.
const cleanName = s => (typeof s === "string" ? s : "").replace(/[\p{Cc}\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, "").replace(/\s+/g, " ").trim().slice(0,16) || "Jucător";
// Players in the game now, from their last valid messages: a fake message on someone's channel can't remove them.
// If a name is already used, the player who came later gets a number after it.
function present(only){
  const out = {}, key = n => n.normalize("NFKC").toLowerCase();
  const used = new Set(G.manual.map(m => key(m.name)));
  if (PHONE) used.add(key(P.name));
  for (const pid in newest){
    if (only ? !only.has(pid) : !isHere(newest[pid])) continue;
    const l = newest[pid].live; let name = l.name;
    for (let i = 2; used.has(key(name)); i++) name = `${l.name.slice(0, 11)} (${i})`;
    used.add(key(name));
    out[pid] = Object.assign({}, l, {name});
  }
  return out;
}

function ranking(){
  return Object.entries(G.scores).map(([pid,v]) => ({pid, name:v.name, score:v.score})).sort((a,b) => b.score - a.score);
}

// Products shown in earlier games on this device: id -> when. New games use products not shown yet first.
const seenGet = () => { const s = store.get("cc-seen"); return s && typeof s === "object" && !Array.isArray(s) ? s : {}; };
function markSeen(keys){
  const old = seenGet(), s = {}; let t = Date.now();
  for (const k in old) if (PBY[k] && old[k] > 0) { s[k] = old[k]; t = Math.max(t, old[k] + 1); }
  for (const k of keys) s[k] = t;
  store.set("cc-seen", s);
}
// The pool in drawing order: unseen products first, then the seen ones, starting with the half shown longest ago
// (shuffled, so a second pass through the catalog doesn't bring the products back in the same order).
function drawOrder(pool, need, seen = seenGet()){
  const fresh = shuffle(pool.filter(k => !seen[k]));
  const rest = pool.filter(k => seen[k]).sort((a,b) => seen[a] - seen[b]);
  const cut = Math.max(need - fresh.length, Math.ceil(rest.length/2));
  return fresh.concat(shuffle(rest.slice(0, cut)), shuffle(rest.slice(cut)));
}

function startGame(){
  G.n = G.want || G.n;   // rounds chosen in the settings; a small category may have fewer products
  if (G.cat !== "super") G.mode = "single";
  const ch = chainsSel();
  let fast = FAST.filter(p => !ch.length || ch.includes(p.st)); if (!fast.length) fast = FAST;
  const pool = (G.cat === "home" ? (renting() ? RENT_ON : HOMES_ON) : G.cat === "fast" ? fast : PRODUCTS).map(p => p.i);
  if (G.mode === "basket"){
    // baskets of 4-5 different products; products don't repeat until all were used
    const sizes = Array.from({length:G.n}, () => 4 + Math.floor(Math.random()*2));
    let bag = drawOrder(pool, sizes.reduce((a,b) => a + b, 0)); G.deck = [];
    for (const size of sizes){
      const b = [];
      while (b.length < size){
        if (!bag.length) bag = shuffle(pool);
        const k = bag.shift(); if (!b.includes(k)) b.push(k);
      }
      G.deck.push(b);
    }
  } else {
    G.deck = drawOrder(pool, G.n).slice(0, G.n).map(k => [k]);
  }
  G.n = G.deck.length;
  G.scores = {}; G.team = 0; G.teamN = 0;
  for (const p of players()) G.scores[p.pid] = {name:p.name, score:0};
  G.counted = !SOLO && players().length > 0;   // a game started without players is a try-out; solo games aren't counted
  if (G.counted) countGame("start", players().length);
  G.r = 0; G.hist = [];
  nextRound();
}
function nextRound(){
  if (G.r >= G.n){
    G.ph = "final"; if (SOLO) soloFinish();
    if (G.counted){ G.counted = false; countGame("end"); }
    renderHost(); publish(); return;
  }
  G.r++; markSeen(G.deck[G.r-1]);
  G.ph = "guess"; G.guesses = {}; G.gtime = {}; G.res = null; G.nextAt = 0;
  G.end = G.timer ? Date.now() + G.timer*1000 : 0;
  lastLeft = -1;
  renderHost(); publish();
}
function reveal(){
  if (G.ph !== "guess") return;
  collect();
  // guesses typed by the host for players without a phone
  for (const m of G.manual){ const el = $("mg-"+m.pid); const v = el ? parseMoney(el.value, cy()) : null; if (v) G.guesses[m.pid] = v; }
  const price = cur().p, names = Object.fromEntries(players().map(p => [p.pid, p.name]));
  let rows = Object.entries(G.guesses).map(([pid,g]) => ({pid, name: names[pid] || (G.scores[pid]||{}).name || "Jucător", g, err: Math.abs(g-price)}));
  const best = rows.length ? Math.min(...rows.map(r => r.err)) : 0;
  for (const r of rows){
    r.pts = basePts(r.g, price);
    r.exact = r.err/price <= 0.02;
    if (r.exact) r.pts += 50;
    r.best = r.err === best;
    if (r.best && !SOLO) r.pts += 25;
    r.fast = 0;
  }
  // Speed bonus: for the same price, the fastest gets +20, the second +10.
  // Only for guesses sent from phones (guesses typed on the TV have no timestamp).
  const tm = pid => (G.gtime && G.gtime[pid]) || Infinity;
  const groups = {};
  for (const r of rows) (groups[r.g.toFixed(2)] = groups[r.g.toFixed(2)] || []).push(r);
  for (const k in groups){
    const g = groups[k].filter(r => isFinite(tm(r.pid))).sort((a,b) => tm(a.pid) - tm(b.pid));
    if (groups[k].length < 2) continue;
    if (g[0]){ g[0].fast = 20; g[0].pts += 20; }
    if (g[1]){ g[1].fast = 10; g[1].pts += 10; }
  }
  for (const r of rows){
    if (!G.scores[r.pid]) G.scores[r.pid] = {name:r.name, score:0};
    G.scores[r.pid].name = r.name;
    G.scores[r.pid].score += r.pts;
  }
  rows.sort((a,b) => (a.err - b.err) || (b.fast - a.fast) || (tm(a.pid) - tm(b.pid)));
  let team = null;
  if (rows.length){
    const avg = Math.round(rows.reduce((s,r) => s + r.g, 0) / rows.length * 100)/100;
    team = {avg, pts: basePts(avg, price)};
    G.team += team.pts; G.teamN++;
  }
  G.res = {rows, team};
  G.ph = "reveal"; G.nextAt = autoNext();
  if (SOLO) G.hist.push({k: G.deck[G.r-1], p: price, g: rows.length ? rows[0].g : 0, pts: rows.length ? rows[0].pts : 0});
  renderHost(); publish();
}

function renderPlayersSide(){
  if (PHONE) return phoneRender();
  // status table: who is in and, while guessing, who has answered (no points here)
  const list = players().slice().sort((x, y) => x.name.localeCompare(y.name, "ro"));
  const out = list.map(p => {
    let st = p.live ? "pe telefon" : "fără telefon";
    let cls = "";
    if (G.ph === "guess"){
      if (!p.live) return `<li>${esc(p.name)} <input id="mg-${esc(p.pid)}" inputmode="decimal" placeholder="${isEur(cy()) ? "€" : "lei"}" aria-label="Ghicitul lui ${esc(p.name)}"></li>`;
      if (p.pid in G.guesses){ st = "a introdus răspunsul"; cls = " done"; } else st = "se gândește…";
    }
    return `<li><span>${esc(p.name)}</span><span class="st${cls}">${st}</span></li>`;
  });
  // scoreboard: a separate table under the status table, once the game has started
  const rk = G.ph === "lobby" ? [] : ranking();
  $("hScoreBox").classList.toggle("hide", !rk.length);
  $("hScore").innerHTML = rk.map((r, i) => `<li><span><span class="rk">${i+1}.</span>${esc(r.name)}</span><span class="pts">${r.score} p</span></li>`).join("");
  // keep values typed by the host across re-renders
  const kept = {}; for (const m of G.manual){ const el = $("mg-"+m.pid); if (el) kept[m.pid] = el.value; }
  const act = document.activeElement, foc = act && act.id.startsWith("mg-") ? [act.id, act.selectionStart, act.selectionEnd] : null;
  $("hPlayers").innerHTML = out.join("") || `<li class="mut" style="font-weight:400">Încă nu a intrat nimeni.</li>`;
  for (const pid in kept){ const el = $("mg-"+pid); if (el) el.value = kept[pid]; }
  if (foc && $(foc[0])){ $(foc[0]).focus(); $(foc[0]).setSelectionRange(foc[1], foc[2]); }
  $("hSideTitle").textContent = `Jucători (${list.length})`;
}

// chains selected for Fast food: [] = all (G.st is "all" or a list; older saved games may hold a single name)
function chainsSel(){ const s = G.st; if (Array.isArray(s)) return s.filter(c => CHAINS.includes(c)); return (s && s !== "all" && CHAINS.includes(s)) ? [s] : []; }
const chainsTxt = () => { const s = chainsSel(); return s.length ? s.join(", ") : "Toate lanțurile"; };
// close the restaurant dropdown when tapping outside it
document.addEventListener("click", e => { const d = $("dd"); if (d && d.open && !d.contains(e.target)) d.open = false; });
const siteTxt = () => IN_CLAUDE || !location.host ? "același link" : `<b>${esc(location.host + location.pathname.replace(/\/(index\.html)?$/, ""))}</b>`;
// ---------- invite: a link (and QR code) that opens the game with the code filled in ----------
let codeOk = false;   // the code is final only after the check that no other game uses it
const joinUrl = () => location.origin + location.pathname.replace(/index\.html$/, "") + "#joc=" + G.code + (KEYS ? "-" + KEYS.fp : "");
async function shareLink(){
  const url = joinUrl(), msg = $("shMsg");
  if (navigator.share){
    try { await navigator.share({url}); return; }   // only the link, so "Copy" gives a clean link
    catch(e){ if (e.name === "AbortError") return; }   // closed by the user
  }
  try { await navigator.clipboard.writeText(url); msg.textContent = "Link copiat. Trimite-l jucătorilor."; }
  catch(e){ msg.textContent = url; }   // can't copy here: show it
}
function qrSVG(text){
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-4 -4 ${n+8} ${n+8}" role="img" aria-label="Cod QR pentru intrarea în joc" shape-rendering="crispEdges"><path fill="#000" d="${d}"/></svg>`;
}
function renderShare(){
  const el = $("share"); if (!el || !codeOk || IN_CLAUDE) return;
  el.innerHTML = `<div id="shQr"></div><button type="button" class="ghost" id="shBtn">Trimite linkul</button><p class="small" id="shMsg" role="status"></p>`;
  $("shBtn").onclick = shareLink;
  loadScript("js/qrcode.js").then(() => { const b = $("shQr"); if (b) b.innerHTML = qrSVG(joinUrl()) + `<p class="small">Scanează ca să intri direct</p>`; }, () => {});
}
function setupHTML(){
  return `
      <div class="setup">
        <div><label for="sC">Categorie${G.cat === "home" ? '<span class="badge wip">În lucru</span>' : ""}</label><select id="sC">${[["super","Supermarket"],["fast","Fast-food"],["home","Imobiliare (în lucru)"]].map(([v,t])=>`<option ${v===G.cat?"selected":""} value="${v}">${t}</option>`).join("")}</select></div>
        ${G.cat === "fast" ? `<div><label id="ddLbl">Restaurante</label><details class="dd" id="dd"><summary aria-labelledby="ddLbl"><span id="ddTxt">${esc(chainsTxt())}</span></summary><div class="ddlist">${[["all","Toate lanțurile"]].concat(CHAINS.map(c=>[c,c])).map(([v,t]) => `<label class="ddi"><input type="checkbox" data-ch="${esc(v)}">${esc(t)}</label>`).join("")}</div></details></div>` : ""}
        ${G.cat !== "home" ? "" : `<div><label for="sD">Tip</label><select id="sD"><option value="buy">De cumpărat</option><option value="rent" ${renting() ? "selected" : ""} ${RENT_ON.length ? "" : "disabled"}>De închiriat${RENT_ON.length ? "" : " (în curând)"}</option></select></div>`}
        ${G.cat !== "super" ? "" : `<div><label for="sM">Mod de joc</label><select id="sM">${[["single","Produs individual"],["basket","Coș de 4–5 produse (ghicești totalul)"]].map(([v,t])=>`<option ${v===G.mode?"selected":""} value="${v}">${t}</option>`).join("")}</select></div>`}
        <div><label for="sN">${SOLO ? "Întrebări" : "Runde"}</label><select id="sN">${(SOLO ? [5,10] : [5,10,15,20,30]).map(v=>`<option ${v===(G.want||G.n)?"selected":""} value="${v}">${v}</option>`).join("")}</select></div>
        <div><label for="sT">${G.cat === "home" ? "Timp pe proprietate" : "Timp pe produs"}</label><select id="sT">${[[20,"20 secunde"],[30,"30 secunde"],[45,"45 secunde"],[60,"60 secunde"],[90,"90 secunde"],[120,"2 minute"],[0,"Fără limită"]].map(([v,t])=>`<option ${v===G.timer?"selected":""} value="${v}">${t}</option>`).join("")}</select></div>
      </div>${G.cat === "home" ? homeNote() : ""}`;
}
// how many properties there are, and a clear warning while they are only examples
function homeNote(){
  const n = (renting() ? RENT_ON : HOMES_ON).length;
  return `<p class="small hnote">${HOMES_ARE_EX && !renting()
    ? `<b>Deocamdată sunt doar ${n} proprietăți de exemplu, cu prețuri inventate.</b> Anunțurile reale se adaugă în data/homes.js.`
    : `${n === 1 ? "E o singură proprietate" : `Sunt ${n} proprietăți`}, deci cel mult ${n === 1 ? "o rundă" : `${n} runde`}.`} ${renting() ? "Chiria se ghicește în euro pe lună." : "Prețurile se ghicesc în euro."}</p>`;
}
function bindSetup(){
  const rerender = () => PHONE ? phoneRender(null, true) : renderHost();
    if ($("sM")) $("sM").onchange = e => { G.mode = e.target.value; if (G.mode === "basket" && G.timer && G.timer < 45) G.timer = 45; saveG(); rerender(); };
    if ($("sD")) $("sD").onchange = e => { G.deal = e.target.value; saveG(); rerender(); };
    $("sN").onchange = e => { G.want = +e.target.value; saveG(); };
    $("sT").onchange = e => { G.timer = +e.target.value; saveG(); };
    $("sC").onchange = e => { G.cat = e.target.value; G.st = "all"; if (G.cat !== "super") G.mode = "single"; if (G.cat === "home" && G.timer && G.timer < 90) G.timer = 90; saveG(); rerender(); };
    const ddSync = () => {
      const sel = chainsSel();
      document.querySelectorAll("input[data-ch]").forEach(x => { x.checked = x.dataset.ch === "all" ? !sel.length : sel.includes(x.dataset.ch); });
      const t = $("ddTxt"); if (t) t.textContent = chainsTxt();
    };
    ddSync();
    document.querySelectorAll("input[data-ch]").forEach(cb => cb.onchange = () => {
      const v = cb.dataset.ch;
      let sel = chainsSel();
      if (v === "all") sel = [];
      else if (cb.checked){ if (!sel.includes(v)) sel.push(v); }
      else sel = sel.filter(x => x !== v);
      if (sel.length === CHAINS.length) sel = [];   // all ticked = all chains
      G.st = sel.length ? sel : "all"; saveG(); ddSync();
    });
}

function renderHost(){
  if (PHONE) return phoneRender();
  closeViewer();
  $("hCode").textContent = G.code;
  const m = $("hMain");
  if (G.ph === "lobby"){
    m.innerHTML = `
      <div class="howto">
        <div class="share" id="share"></div>
        <h2>Intrați în joc</h2>
        <ol>
          <li>${IN_CLAUDE ? "" : "Scanați codul QR sau deschideți linkul primit. Altfel, "}${IN_CLAUDE ? "Deschideți" : "deschideți"} ${siteTxt()} pe telefon și alegeți <b>Am un cod de joc</b>.</li>
          <li>Scrieți-vă numele${IN_CLAUDE ? " și codul" : " și, dacă nu e deja completat, codul"} <b>${esc(G.code)}</b>.</li>
          <li>${G.cat === "home" ? `Uitați-vă la poze și la detalii, apoi scrieți ${renting() ? "chiria pe lună" : "prețul cerut"}, în <b>euro</b>.` : G.mode === "basket" ? "La fiecare coș, scrieți <b>totalul</b> în lei pentru toate produsele din el." : "La fiecare produs, scrieți prețul în lei."} Cine e mai aproape ia mai multe puncte.</li>
        </ol>
      </div>
${setupHTML()}
      <div class="actions"><button id="hStart">Începe jocul</button></div>
      <p class="small">Punctaj: până la 100 de puncte după cât de aproape ești, +25 pentru cel mai apropiat, +50 dacă nimerești la 2% de prețul real. Dacă mai mulți dau același preț, cel mai rapid ia +20 și al doilea +10. Media tuturor e ghicitul echipei.</p>`;
    bindSetup(); renderShare();
    $("hStart").onclick = () => { if (!players().length && !window.confirmNoPlayers){ window.confirmNoPlayers = true; $("hStart").textContent = "Nu e niciun jucător. Începe oricum"; return; } startGame(); };
  }
  else if (G.ph === "guess"){
    const c = cur(), x0 = c.items[0];
    const body = c.home
      ? homeHTML(homeState(x0), x0.n, x0.s, true)
      : c.basket
      ? `<div class="basket">${c.items.map(x => `<div class="bitem"><img src="${esc(PIC(x.i))}" alt="${esc(x.n)}">${LAB(x)}<b>${esc(x.n)}</b><span class="sz">${esc(x.s)}</span></div>`).join("")}</div>`
      : `<div class="prod"><img class="ph" src="${esc(PIC(x0.i))}" alt="${esc(x0.n)}"><div>${LAB(x0)}<h2>${esc(x0.n)}</h2><div class="sz">${esc(x0.s)}</div></div></div>`;
    const btn = `<button id="hReveal" class="red">${c.basket ? "Dezvăluie totalul" : "Dezvăluie prețul"}</button>`;   // for a property: on top, as the card is tall
    m.innerHTML = `
      <div class="rnd"><span class="lbl">${unit()} ${G.r} din ${G.n}${c.basket ? `, ${c.items.length} produse. Ghiciți totalul.` : ""}</span>${c.home ? btn : ""}<span class="timer" id="hTimer">${G.timer ? G.timer : ""}</span></div>
      ${body}
      ${c.home ? "" : `<div class="actions">${btn}</div>`}`;
    if (c.home) bindHome(m.querySelector(".home"), x0.n);
    $("hReveal").onclick = reveal;
  }
  else if (G.ph === "reveal"){
    const c = cur(), R = G.res;
    const vals = R.rows.map(r => r.g).concat([c.p]);
    const max = Math.max(c.p*2, ...vals) * 1.08;
    const pos = v => Math.min(100, v/max*100);
    // same price = one marker with all names; nearby markers are lifted onto different rows
    const byVal = {};
    for (const r of R.rows) (byVal[r.g.toFixed(2)] = byVal[r.g.toFixed(2)] || {g:r.g, names:[]}).names.push(r.name);
    let lastPos = -100, lift = 0;
    const marks = Object.values(byVal).sort((x,y) => x.g - y.g).map(m => {
      const x = pos(m.g);
      lift = (x - lastPos < 14) ? (lift + 1) % 3 : 0; lastPos = x;
      return `<div class="mk" style="left:${x}%;top:${-lift*22}px">${esc(m.names.join(", "))}<i style="height:${40 + lift*22}px"></i></div>`;
    }).join("");
    m.innerHTML = `
      <div class="rnd"><span class="lbl">${unit()} ${G.r} din ${G.n}${c.basket ? ": totalul coșului" : `: ${esc(c.items[0].n)}, ${esc(c.items[0].s)}`}</span></div>
      <div class="reveal">
        <div>
          <div class="scale" aria-hidden="true"><div class="axis"></div>${marks}<div class="mk real" style="left:${pos(c.p)}%"><i></i>${money(c.p, cy())}</div></div>
        </div>
        <div class="pricetag">${c.basket ? `<div class="what">Totalul celor ${c.items.length} produse</div>` : `<img class="tagimg${c.home ? " cover" : ""}" src="${esc(PIC(c.items[0].i))}" alt=""><div class="what">${esc(c.items[0].n)}, ${esc(c.items[0].s)}${c.items[0].ff ? `, ${esc(c.items[0].st)}` : ""}</div>`}${tagM(c.p, cy())}${c.home ? homePpm(homeReveal(c.items[0])) : ""}</div>
      </div>
      <div class="res">${R.rows.length ? R.rows.map((r,i) => `<div class="row"><b>${i+1}</b><span>${esc(r.name)}${r.exact?'<span class="badge">Fix!</span>':''}${r.fast?`<span class="badge fast">Rapid +${r.fast}</span>`:''}</span><span>${money(r.g, cy())}</span><span class="pts">+${r.pts}</span></div>`).join("") : `<p class="mut">Nimeni n-a trimis un preț în runda asta.</p>`}</div>
      ${R.team ? `<div class="team">Media tuturor: <b>${money(R.team.avg, cy())}</b>, adică ${R.team.pts} puncte de precizie pentru echipă.</div>` : ""}
      ${c.basket ? `<div class="bprices">${c.items.map(x => `<div><img src="${esc(PIC(x.i))}" alt=""><span>${esc(x.n)}, ${esc(x.s)}${x.ff ? `, ${esc(x.st)}` : ""}</span><b>${lei(x.p)}</b></div>`).join("")}</div>` : ""}
      <div class="src">Sursa ${c.basket ? "prețurilor" : "prețului"}: ${c.home ? homeSrc(homeReveal(c.items[0])) : [...new Set(c.items.map(x => SRC[x.src]))].map(esc).join("; ")}</div>
      <div class="actions"><button id="hNext">${nextBtn()}</button></div>`;
    $("hNext").onclick = nextRound;
  }
  else if (G.ph === "final"){
    const rk = ranking(), tp = G.teamN ? Math.round(G.team / G.teamN) : 0;
    m.innerHTML = `
      <div class="final"><h2>${rk.length ? `${esc(rk[0].name)} a câștigat!` : "Gata jocul!"}</h2></div>
      <div class="podium res">${rk.map((r,i) => `<div class="row"><b>${i+1}</b><span>${esc(r.name)}</span><span></span><span class="pts">${r.score} p</span></div>`).join("")}</div>
      <div class="team">Echipa a avut o precizie medie de ${tp}% (media ghicirilor față de prețul real).</div>
      <div class="actions"><button id="hAgain">Joc nou, aceiași jucători</button><button class="ghost" id="hLobby">Înapoi la start</button></div>`;
    $("hAgain").onclick = () => { G.id = rid(6); startGame(); };
    $("hLobby").onclick = () => { G.id = rid(6); G.ph = "lobby"; renderHost(); publish(); };
  }
  renderPlayersSide();
}

async function startHost(){
  show("host");
  G = loadG();
  renderHost();
  startEngine();
}
async function startEngine(){
  keepAwake();
  $("hManAdd").onclick = () => {
    const n = $("hManName").value.trim().slice(0,16); if (!n) return;
    const pid = "m" + rid(5);
    G.manual.push({pid, name:n});
    if (G.ph !== "lobby") G.scores[pid] = {name:n, score:0};
    $("hManName").value = ""; renderPlayersSide(); saveG();
  };
  $("hManName").onkeydown = e => { if (e.key === "Enter") $("hManAdd").click(); };
  $("hFull").onclick = () => { try { document.documentElement.requestFullscreen().catch(()=>{}); } catch(e){} };
  tick = setInterval(() => {
    if (G.ph === "reveal" && G.nextAt){
      const nx = nextLeft();
      // TV only: a phone host already sees the countdown at the top of the screen, like every other phone
      const b = PHONE ? null : $("hNext"); if (b) b.textContent = nextBtn();
      if (nx !== lastNx){ lastNx = nx; publish(); }   // phones show the same countdown
      if (Date.now() >= G.nextAt) nextRound();
      return;
    }
    if (G.ph !== "guess") return;
    collect();
    if (G.timer){
      const left = Math.max(0, Math.ceil((G.end - Date.now())/1000));
      const t = $("hTimer"); if (t){ t.textContent = left; t.classList.toggle("low", left <= 5); }
      if (left !== lastLeft){ lastLeft = left; publish(); }
      if (left <= 0) reveal();
    }
  }, 250);
  if (SOLO) return;   // nobody to connect to

  if (!SEC.ok){
    $("hConn").textContent = "Browserul acesta nu poate găzdui jocul cu telefoane. Adăugați jucătorii mai jos sau deschideți jocul în Chrome, Safari sau Firefox.";
    if (PHONE) phoneRender();
    return;
  }
  KEYS = await SEC.host(G.keys);
  G.keys = KEYS.jwk; saveG();
  hRoom = await joinRoom(G.code, true, KEYS.spk);
  for (let tries = 0; hRoom === "taken" && tries < 5; tries++){
    // code already used by another game: pick another
    G.code = rid(4); renderHost(); hRoom = await joinRoom(G.code, true, KEYS.spk);
  }
  if (hRoom === "taken") hRoom = null;
  codeOk = !!hRoom; renderShare();
  if (PHONE) liveUpdated({});
  if (!hRoom){
    if (PHONE){ phoneRender(); return; }
    $("hConn").textContent = "Telefoanele nu se pot conecta aici. Adăugați jucătorii mai jos și introduceți voi ghicirile lor.";
    return;
  }
  $("hConn").textContent = "Telefoanele intră cu codul de sus. Dacă cineva nu reușește, adăugați-l mai jos.";
  let peersSeq = 0;
  hRoom.onPeers(async ch => {
    if (ch.bye){
      const p = typeof ch.bye.pid === "string" && PID_RE.test(ch.bye.pid) ? newest[ch.bye.pid] : null;
      if (p && p.bye && p.bye === ch.bye.b){ p.gone = true; liveUpdated(present()); }
      return;
    }
    const my = ++peersSeq, here = new Set();
    await Promise.all(ch.peers.map(async p => {
      const pr = p.presence || {};
      if (p.sameTab || pr.role !== "player") return;
      try { if (await openGuess(pr, p.updatedAt)) here.add(pr.pid); } catch(e){}   // one bad message must not stop the others
    }));
    // on claude.ai the room itself says who is here
    if (!IN_CLAUDE) liveUpdated(present()); else if (my === peersSeq) liveUpdated(present(here));
  }, () => { $("hConn").textContent = "Conexiunea cu telefoanele s-a oprit. Puteți continua cu ghiciri introduse manual."; });
  publish();
}
function liveUpdated(next){
    if (PHONE) next[P.pid] = Object.assign({name: P.name}, SELF);
    const names = l => Object.keys(l).sort().map(k => k + l[k].name).join("|");
    const joined = names(live) !== names(next);
    live = next;
    const before = Object.keys(G.guesses).length;
    collect();
    // every phone player answered and nobody is manual: reveal automatically
    if (G.ph === "guess" && !G.manual.length){
      const ids = Object.keys(live);
      if (ids.length && ids.every(id => id in G.guesses)) { const id = G.id, r = G.r; setTimeout(() => { if (G.id === id && G.r === r) reveal(); }, SOLO ? 0 : 900); }
    }
    renderPlayersSide();
    const sent = Object.keys(G.guesses).length !== before;
    // without a TV, the phones also show who is in and how many have answered
    if (PHONE && (sent || joined)) publish(); else if (sent) saveG();
}

// ================= PHONES-ONLY GAME (no TV) =================
let ctlKey = "";
function phoneRender(s, force){
  if (!PHONE || !G) return;
  H = cleanState(s || hostState());
  renderPlayer();
  renderCtl(force);
}
function renderCtl(force){
  const el = $("pCtl"), key = [G.ph, G.id, G.r, G.cat, G.mode, G.code].join(":");
  if (G.ph === "lobby"){
    if (SOLO){
      if (key !== ctlKey || force){ el.innerHTML = soloLobby(); bindSetup(); $("cStart").onclick = startGame; }
      ctlKey = key; return;
    }
    if (key !== ctlKey || force){
      el.innerHTML = `
        <div class="pcard lobby"><div class="cols"><div>
          <h2>Joc fără televizor</h2>
          <p class="mut">${IN_CLAUDE ? "Spune-le celorlalți codul." : "Trimite-le celorlalți linkul sau spune-le codul."} Cu codul, ei deschid ${siteTxt()}, aleg <b>Am un cod de joc</b> și scriu codul.</p>
          <div class="pcode">${esc(G.code)}</div>
          <div class="share" id="share"></div>
          <p class="small" id="ctlPl"></p>
          </div><div>
          ${setupHTML()}
          <button id="cStart" style="width:100%">Începe jocul</button>
          <p class="small" style="margin-top:10px">Joci și tu de pe ecranul ăsta. Tu treci la produsul următor după fiecare dezvăluire.</p>
        </div></div></div>`;
      bindSetup(); renderShare();
      $("cStart").onclick = startGame;
    }
    const pl = players();
    $("ctlPl").textContent = `În joc (${pl.length}): ` + pl.map(p => p.name).join(", ");
  } else if (key !== ctlKey || force){
    if (G.ph === "guess"){
      el.innerHTML = `<button id="cReveal" class="${SOLO ? "ghost" : "red"}" style="width:100%;margin-top:12px">${SOLO ? "Nu știu, arată prețul" : G.mode === "basket" ? "Dezvăluie totalul acum" : "Dezvăluie prețul acum"}</button>`;
      $("cReveal").onclick = reveal;
    } else if (G.ph === "reveal"){
      el.innerHTML = `<button id="cNext" style="width:100%;margin-top:12px">${nextLabel()}</button>`;
      $("cNext").onclick = nextRound;
      if (SOLO) $("cNext").focus({preventScroll:true});   // Enter goes on
    } else if (G.ph === "final"){
      el.innerHTML = `<button id="cAgain" style="width:100%;margin-top:12px">${SOLO ? "Joacă din nou" : "Joc nou, aceiași jucători"}</button><button id="cLobby" class="ghost" style="width:100%;margin-top:10px">Schimbă setările</button>`;
      $("cAgain").onclick = () => { G.id = rid(6); startGame(); };
      $("cLobby").onclick = () => { G.id = rid(6); G.ph = "lobby"; publish(); };
    }
  }
  ctlKey = key;
}
function startPhoneHost(){
  show("player"); PHONE = true;
  const saved = store.get("cc-player") || {};
  P.pid = saved.pid || ("p" + rid(8)); P.name = saved.name || "";
  $("pBody").innerHTML = `
    <div class="pcard">
      <h2>Joc fără televizor</h2>
      <p class="mut">Creezi jocul aici și primești un cod. Ceilalți intră cu codul de pe telefoanele sau calculatoarele lor. Fiecare vede produsele și rezultatele pe ecranul lui.</p>
      <form id="cForm">
        <label for="cName">Numele tău</label><input id="cName" maxlength="16" autocomplete="nickname" value="${esc(P.name)}">
        <p class="small" id="cMsg"></p>
        <button style="width:100%;margin-top:6px">Creează jocul</button>
      </form>
    </div>`;
  $("cForm").onsubmit = e => {
    e.preventDefault();
    const n = $("cName").value.trim().slice(0,16);
    if (!n){ $("cMsg").textContent = "Scrie-ți numele."; return; }
    P.name = n; store.set("cc-player", Object.assign({}, saved, {pid:P.pid, name:n}));
    G = loadG();
    liveUpdated({});
    publish();
    startEngine();
  };
}
