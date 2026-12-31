// Solo game: one player, 5 or 10 questions, no code and no connection.
// It runs on the same engine as the phones-only game (PHONE), with SOLO on top.

// resume = the page was reloaded during a game: go on from the same question
function startSolo(resume){
  show("player"); PHONE = true; SOLO = true;
  P.pid = "solo"; P.name = "Tu";
  const old = store.get("cc-solo");
  if (resume && canResume(old) && (old.ph === "guess" || old.ph === "reveal")){
    G = old;
    if (G.ph === "guess" && G.timer) G.end = Date.now() + G.timer*1000;
  } else {
    G = newGame(); G.n = G.want = 5;
    // keep the choices from last time
    if (old && old.v === 2) for (const k of ["cat", "mode", "deal", "st", "timer"]) if (k in old) G[k] = old[k];
    if (old && old.want === 10) G.n = G.want = 10;
  }
  liveUpdated({});
  publish();
  startEngine();
}

const soloLobby = () => `
  <div class="pcard">
    <h2>Joc de unul singur</h2>
    <p class="mut">Ghicești singur, în ritmul tău. După fiecare răspuns vezi imediat prețul real.</p>
    ${setupHTML()}
    <button id="cStart" style="width:100%">Începe jocul</button>
    <p class="small" style="margin:12px 0 0">Punctaj: până la 100 de puncte după cât de aproape ești, +50 dacă nimerești la 2% de prețul real.</p>
  </div>`;

// the best score is kept separately for each kind of game, on this device only
function soloFinish(){
  const key = [G.cat, renting() ? "rent" : G.mode, G.n].join(":"), all = store.get("cc-best") || {}, prev = numOr(all[key], 0);
  const score = G.hist.reduce((t, h) => t + h.pts, 0);
  G.best = {score, prev, record: score > prev};
  if (score > prev){ all[key] = score; store.set("cc-best", all); }
}

function soloFinal(){
  const b = G.best, u = cy(), max = G.hist.length * 150;
  const acc = Math.round(G.hist.reduce((t, h) => t + (h.g ? basePts(h.g, h.p) : 0), 0) / (G.hist.length || 1));
  return `
    <div class="pcard fin">
      <h2>Gata jocul!</h2>
      <div class="bigpts">${b.score} p</div>
      <p class="mut" style="margin:4px 0 14px">din ${max} posibile</p>
      <p style="margin:0">Precizie medie: <b>${acc}%</b></p>
      <p style="margin:4px 0 0">${b.record && b.prev ? `<b>Record nou!</b> Înainte aveai ${b.prev} p.` : b.record ? "Ăsta e primul tău record la jocul ăsta." : `Recordul tău: <b>${b.prev} p</b>`}</p>
    </div>
    <div class="recapbox"><h3>Răspunsurile tale</h3>
    <div class="bprices recap">${G.hist.map(h => `<div><img src="${esc(PIC(h.k[0]))}" alt=""><span>${esc(h.k.length > 1 ? `Coș de ${h.k.length} produse` : PBY[h.k[0]].n)}<small>${h.g ? `Ai zis ${money(h.g, u)}, costă ${money(h.p, u)}` : `Fără răspuns, costă ${money(h.p, u)}`}</small></span><b>+${h.pts}</b></div>`).join("")}</div></div>`;
}
