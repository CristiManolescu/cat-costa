// Player: a phone that joins with a code.
// ================= PLAYER (phone) =================
let P = {pid:null, name:"", code:"", tok:"", pin:"", fp:"", bye:"", q:0, sent:{}, last:{g:null, r:null, v:null}}, pRoom = null, H = null, hostSeen = false, BOX = null;

// Send this player's name and guess, encrypted so only the host can read them.
function pSet(extra){
  if (PHONE){ SELF = Object.assign({g:null, r:null, v:null}, extra || {}); liveUpdated(Object.fromEntries(Object.entries(live).filter(([k]) => k !== P.pid))); return; }
  P.last = Object.assign({g:null, r:null, v:null}, extra || {});
  pSend();
}
async function pSend(){
  if (!pRoom || !BOX || !H || !H.k) return;   // waits for the host's key
  try {
    const box = await BOX.seal(H.k, Object.assign({pid:P.pid, t:P.tok, b:P.bye, name:P.name, n:Date.now()}, P.last));
    await pRoom.presence({role:"player", pid:P.pid, pk:BOX.pk, iv:box.iv, ct:box.ct});
  } catch(e){}
}
const savePlayer = () => store.set("cc-player", {pid:P.pid, name:P.name, code:P.code, tok:P.tok, pin:P.pin, pinCode:P.pinCode});

// A new game: a new id and token (the host of an earlier game knows the old ones), and no trusted host yet.
function newIdentity(){
  P.pid = "p" + rid(8); P.tok = SEC.token(); P.pin = ""; P.q = 0; H = null; hostSeen = false;
}
const leaveRoom = () => { if (pRoom && pRoom.leave) pRoom.leave({pid:P.pid, b:P.bye}).catch(()=>{}); pRoom = null; };

// fromLink: opened from an invite link, so the code is already known and only the name is needed
function renderJoin(msg, fromLink){
  $("pBody").innerHTML = `
    <div class="pcard">
      <h2>Intră în joc</h2>
      <p class="mut">${fromLink ? `Ai fost invitat în jocul <b>${esc(P.code)}</b>. Scrie-ți numele și intră.` : "Codul e afișat pe ecranul gazdei."}</p>
      <form id="pForm">
        <label for="pName">Numele tău</label><input id="pName" maxlength="16" autocomplete="nickname" value="${esc(P.name)}">
        <div${fromLink ? ' class="hide"' : ""}><label for="pCode">Codul jocului</label><input id="pCode" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" style="text-transform:uppercase;letter-spacing:.2em;font-weight:700" value="${esc(P.code)}"></div>
        <p class="small" id="pMsg">${esc(msg || "")}</p>
        <button style="width:100%;margin-top:6px">Intră</button>
      </form>
    </div>`;
  $("pForm").onsubmit = e => {
    e.preventDefault();
    const n = $("pName").value.trim().slice(0,16), c = $("pCode").value.replace(/[^a-z]/gi,"").toUpperCase();
    if (!n){ $("pMsg").textContent = "Scrie-ți numele."; return; }
    if (!/^[A-Z]{4}$/.test(c)){ $("pMsg").textContent = "Codul are 4 litere."; return; }
    if (c !== P.code) P.fp = "";   // the fingerprint belongs to the link's code
    if (c !== P.pinCode){ newIdentity(); P.pinCode = c; }
    P.name = n; P.code = c; savePlayer();
    connectPlayer();
  };
}

async function connectPlayer(){
  $("pBody").innerHTML = `<div class="pcard"><h2>Te conectăm…</h2><p class="mut">Cod ${esc(P.code)}</p></div>`;
  if (!SEC.ok){ renderOffline(); return; }
  // the link names another host than the one trusted before
  if (P.fp && P.pin && (await SEC.fp(P.pin)) !== P.fp){ newIdentity(); savePlayer(); }
  BOX = await SEC.player(); P.bye = SEC.token();
  pRoom = await joinRoom(P.code, false);
  if (!pRoom){ renderOffline(); return; }
  pSet({g:null, r:null, v:null});
  pRoom.onPeers(async ch => {
    const hosts = ch.peers.map(p => p.presence || {}).filter(pr => pr.role === "host" && typeof pr.sj === "string" && typeof pr.sig === "string" && typeof pr.spk === "string");
    for (const pr of hosts){
      // only the host from the invite link, or else the one this phone saw first; anyone else is ignored
      if (P.fp && (await SEC.fp(pr.spk)) !== P.fp) continue;
      if (P.pin && pr.spk !== P.pin) continue;
      if (!(await SEC.verify(pr.spk, pr.sig, pr.sj))) continue;
      let s; try { s = cleanState(JSON.parse(pr.sj)); } catch(e){ s = null; }
      if (!s || s.q <= P.q) continue;                    // an older message arriving late
      if (!P.pin){ P.pin = pr.spk; savePlayer(); }
      const newKey = !H || H.k !== s.k;
      P.q = s.q; H = s; hostSeen = true;
      renderPlayer();
      if (newKey) pSend();
    }
    if (!hostSeen) renderWaitHost();
  }, () => renderOffline());
  setTimeout(() => { if (!hostSeen) renderWaitHost(true); }, 6000);
}

function renderWaitHost(slow){
  $("pBody").innerHTML = `<div class="pcard"><h2>Salut, ${esc(P.name)}!</h2><p class="mut">Aștept gazda cu codul <b>${esc(P.code)}</b>…</p>${slow ? `<p class="small">Verifică codul primit de la gazdă. Dacă e greșit:</p><button class="ghost" id="pBack">Schimbă codul</button>` : ""}</div>`;
  const b = $("pBack"); if (b) b.onclick = () => { leaveRoom(); P.fp = ""; VIEW = "#jucator"; history.replaceState(null, "", VIEW); renderJoin(); };
}

function renderOffline(){
  // no connection: the phone becomes a ticket you show / read to the host
  $("pBody").innerHTML = `
    <div class="pcard">
      <h2>Mod bilețel</h2>
      <p class="mut">Telefonul nu se poate conecta la gazdă. Scrie prețul aici, apasă Blochează și spune-l gazdei când se dezvăluie.</p>
      <div class="guessbox"><input id="oG" inputmode="decimal" placeholder="0,00" aria-label="Prețul tău"><select id="oU" aria-label="Moneda"><option value="lei">lei</option><option value="eur">€</option><option value="rent">€ pe lună</option></select></div>
      <button id="oLock" style="width:100%;margin-top:12px">Blochează</button>
      <div id="oShow"></div>
    </div>`;
  $("oLock").onclick = () => {
    const u = $("oU").value, v = parseMoney($("oG").value, u);
    $("oShow").innerHTML = v ? `<div class="sent">Ghicitul tău blocat:<br><b>${money(v, u)}</b><br><span class="small">${new Date().toLocaleTimeString("ro-RO")}</span></div>` : `<p class="small">${badPrice(u)}</p>`;
  };
}

const pIsBasket = s => Array.isArray(s.b) && s.b.length > 1;
const pUnit = s => isEur(s.u) ? "Proprietatea" : pIsBasket(s) ? "Coșul" : "Produsul";
function pItems(s, prices){
  const b = Array.isArray(s.b) ? s.b : [];
  if (b.length === 1 && s.h && s.ph === "guess") return homeHTML(s.h, b[0][1], b[0][2], false);
  if (b.length === 1){
    const x = b[0];
    return `<div class="pprod${s.h ? " cover" : ""}"><img class="ph" src="${esc(x[4])}" alt=""><span>${x[3] ? `<span class="store">${esc(x[3])}</span><br>` : ""}<b>${esc(x[1])}</b><span class="mut">${esc(x[2])}</span></span></div>`;
  }
  return `<div class="pbasket">${b.map((x, j) => `<div><img src="${esc(x[4])}" alt=""><span>${x[3] ? `<small class="mut">${esc(x[3])}</small><br>` : ""}<b>${esc(x[1])}</b><span class="mut">${esc(x[2])}</span></span>${prices ? `<em>${lei(prices[j])}</em>` : ""}</div>`).join("")}</div>`;
}
// no TV: every phone shows the round results and standings
function pTables(s){
  const me = id => id === P.pid ? ' class="me"' : "";
  const round = s.ph === "reveal" ? `<h3>Runda asta</h3>${(s.res || []).length ? `<ol class="ptab">${s.res.map(r => `<li${me(r[0])}><span>${esc(r[1])}</span><span>${money(r[2], s.u)}</span><b>+${r[3]}</b></li>`).join("")}</ol>` : `<p class="mut">Nimeni n-a trimis un preț.</p>`}${s.team ? `<p class="small">Media echipei: ${money(s.team.avg, s.u)}</p>` : ""}` : "";
  const sc = s.sc || [];
  return `<div class="pcard tabs" style="margin-top:12px">${round}<h3>${s.ph === "final" ? "Clasament final" : "Clasament"}</h3><ol class="ptab">${sc.map(r => `<li${me(r[0])}><span>${esc(r[1])}</span><span></span><b>${r[2]} p</b></li>`).join("")}</ol></div>`;
}
function myRes(){ return (H.res || []).find(x => x[0] === P.pid); }
function myScore(){ const x = (H.sc || []).find(x => x[0] === P.pid); return x ? x[2] : 0; }

function renderPlayer(){
  const s = H;
  if (s.ph === "lobby"){
    if (PHONE){ $("pBody").innerHTML = ""; return; }
    $("pBody").innerHTML = `<div class="pcard"><h2>Ești în joc, ${esc(P.name)}!</h2><p class="mut">${s.nt ? "Așteptăm să pornească jocul." : "Uită-te la ecranul gazdei. Jocul începe imediat."}</p>${s.nt && s.pl ? `<p class="small">În joc (${s.pl.length}): ${s.pl.map(esc).join(", ")}</p>` : ""}</div>`;
    return;
  }
  if (s.ph === "guess"){
    const key = s.id + ":" + s.r, mine = P.sent[key];
    const existing = $("pG");
    // if already on the guess screen for the same round, only update the timer
    if (existing && existing.dataset.k === key){
      const t = $("pT"); if (t) t.textContent = s.left >= 0 ? s.left + " s" : "";
      const gc = $("pGC"); if (gc) gc.textContent = s.gc ? `Au trimis ${s.gc[0]} din ${s.gc[1]}` : "";
      return;
    }
    closeViewer();
    const eu = isEur(s.u), rent = s.u === "rent", timer = `<span class="ptimer" id="pT">${s.left >= 0 ? s.left + " s" : ""}</span>`;
    // for a property the timer and the messages sit in the price bar, always in view
    const say = (v, err) => {
      if (eu){ $("pEcho").textContent = err || (v ? "Ai trimis " + money(v, s.u) : ""); $("pEcho").className = err ? "" : "ok"; }
      else $("pSent").innerHTML = err ? `<p class="small">${err}</p>` : v ? `<div class="sent">Ai trimis <b>${lei(v)}</b><br><span class="small">Poți schimba până se dezvăluie prețul.</span></div>` : "";
    };
    $("pBody").innerHTML = `
      <div class="pcard guess${eu ? " phome" : ""}">
        ${eu ? "" : timer}
        <div class="small">${pUnit(s)} ${s.r} din ${s.n}${pIsBasket(s) ? ". Scrie totalul." : ""}</div>
        ${pItems(s)}
        <form id="pGF">
          ${eu ? `<div class="pbar"><span id="pEcho" aria-live="polite"></span>${timer}</div>` : ""}
          <div class="guessbox"><input id="pG" data-k="${esc(key)}" inputmode="decimal" autocomplete="off" placeholder="${rent ? "450" : eu ? "125.000" : "0,00"}" aria-label="${rent ? "Chiria pe lună, în euro" : eu ? "Prețul tău în euro" : pIsBasket(s) ? "Totalul tău în lei" : "Prețul tău în lei"}" value="${mine ? (eu ? mine.toLocaleString("ro-RO") : String(mine).replace(".", ",")) : ""}"><span>${rent ? "€/lună" : eu ? "€" : "lei"}</span></div>
          <button style="width:100%;margin-top:12px">${mine ? "Schimbă prețul" : "Trimite"}</button>
        </form>
        <p class="small" id="pGC" style="margin:10px 0 0">${s.gc ? `Au trimis ${s.gc[0]} din ${s.gc[1]}` : ""}</p>
        <div id="pSent"></div>
      </div>`;
    if (mine) say(mine);
    window.scrollTo(0, 0);
    // at a computer: type right away (for a property the arrow keys stay on the photos)
    if (!s.h && window.matchMedia("(pointer: fine)").matches) $("pG").focus({preventScroll:true});
    if (s.h) bindHome($("pBody").querySelector(".home"), s.b[0][1]);
    // large sums are easy to mistype: show the number as it was understood
    if (eu) $("pG").oninput = () => { const v = parseEur($("pG").value, s.u); $("pEcho").textContent = v ? "Adică " + money(v, s.u) : ""; $("pEcho").className = ""; };
    $("pGF").onsubmit = e => {
      e.preventDefault();
      const v = parseMoney($("pG").value, s.u);
      if (!v){ say(null, badPrice(s.u)); return; }
      P.sent[key] = v;
      pSet({g:s.id, r:s.r, v});
      say(v);
      $("pG").blur();
    };
    return;
  }
  if (s.ph === "reveal"){
    // countdown to the next product: when only the seconds changed, update just that line
    const key = s.id + ":" + s.r, nxTxt = s.nx >= 0 ? `${s.r >= s.n ? "Clasamentul" : isEur(s.u) ? "Următoarea proprietate" : (pIsBasket(s) ? "Următorul coș" : "Următorul produs")} în ${s.nx} s` : "";
    const nxEl = $("pNx");
    if (nxEl && nxEl.dataset.k === key){ nxEl.textContent = nxTxt; return; }
    const r = myRes();
    closeViewer();
    $("pBody").innerHTML = `
      <div class="pcard rev">
        <div class="pnx" id="pNx" data-k="${esc(key)}">${nxTxt}</div>
        <div class="small">${pUnit(s)} ${s.r} din ${s.n}</div>
        ${pItems(s, s.bp)}
        <div class="pricetag preal"><div class="what">${s.u === "rent" ? "Chiria din anunț" : s.h ? "Prețul din anunț" : pIsBasket(s) ? "Totalul real" : "Prețul real"}</div>${tagM(s.price, s.u)}${s.h ? homePpm(s.h) : ""}</div>
        ${s.h ? `<p class="src">Sursa prețului: ${homeSrc(s.h)}</p>` : ""}
        <div class="mine">${r ? `<p style="margin:6px 0 14px">Tu ai zis ${money(r[2], s.u)}</p><div class="bigpts">+${r[3]}</div>${r[4] ? `<p class="fastnote">Ai fost rapid: +${r[4]} incluse</p>` : ""}<p class="mut" style="margin:4px 0 0">puncte în runda asta. Total: ${myScore()}</p>` : `<p class="mut">N-ai trimis un preț în runda asta.</p><p>Total: <b>${myScore()}</b> puncte</p>`}</div>
      </div>${s.nt ? pTables(s) : ""}`;
    window.scrollTo(0, 0);
    return;
  }
  if (s.ph === "final"){
    window.scrollTo(0, 0);
    if (SOLO){ $("pBody").innerHTML = soloFinal(); return; }
    const sc = s.sc || [], i = sc.findIndex(x => x[0] === P.pid);
    $("pBody").innerHTML = `
      <div class="pcard fin">
        <h2>${i === 0 ? "Ai câștigat!" : "Gata jocul!"}</h2>
        ${i >= 0 ? `<div class="bigpts">Locul ${i+1}</div><p class="mut">${sc[i][2]} puncte</p>` : ""}
        <p>Precizia echipei: <b>${s.tp || 0}%</b></p>
      </div>${s.nt ? pTables(s) : ""}`;
  }
}

function startPlayer(code, fp){
  show("player");
  const saved = store.get("cc-player") || {};
  P.pid = saved.pid || ("p" + rid(8));
  P.name = saved.name || ""; P.fp = fp || ""; P.code = code || saved.code || "";
  P.tok = saved.tok || SEC.token(); P.pin = saved.pin || ""; P.pinCode = saved.pinCode || "";
  savePlayer();
  renderJoin("", !!code);
}
