// Startup and navigation.
// ================= startup =================
// navigation: the in-app back button and the phone/browser back button
let VIEW = "";
// hosting needs the product catalog; players never load it
function asHost(start){
  loadCatalog().then(start, () => {
    document.body.insertAdjacentHTML("afterbegin", `<p role="alert" style="margin:0;padding:12px 18px;background:#D42A25;color:#fff;font-weight:600">Lista de produse nu s-a încărcat. Verificați internetul și reîncărcați pagina.</p>`);
  });
}
$("goHost").onclick = () => { VIEW = "#tv"; location.hash = "tv"; asHost(startHost); };
const linkCode = () => (location.hash.match(/^#joc=([a-z]{4})$/i) || [])[1];   // invite link: #joc=ABCD
$("goPlayer").onclick = () => { VIEW = "#jucator"; location.hash = "jucator"; startPlayer(); };
$("goPhone").onclick = () => { VIEW = "#telefon"; location.hash = "telefon"; asHost(startPhoneHost); };
function goHome(){
  try { if (hRoom && hRoom.leave) hRoom.leave().catch(()=>{}); } catch(e){}
  try { if (typeof pRoom !== "undefined" && pRoom && pRoom.leave) pRoom.leave().catch(()=>{}); } catch(e){}
  if (location.hash) location.hash = ""; else location.reload();
}
$("hBack").onclick = goHome;
$("pHome").onclick = goHome;
window.addEventListener("hashchange", () => { if (location.hash !== VIEW) location.reload(); });
// if an external photo fails to load, hide the alt text
document.addEventListener("error", e => { const t = e.target; if (t && t.tagName === "IMG" && !location.hash.includes("verifica")) { t.alt = ""; t.style.opacity = "0"; } }, true);
// photo check page: index.html#verifica
function showCheck(){
  document.body.innerHTML = `<div style="padding:16px;font-family:sans-serif;background:#fff;color:#111"><h2 id="ckSum">Se verifică ${ALL.length} poze…</h2><div id="ckBad" style="color:#b00;white-space:pre-wrap"></div><div id="ckGrid" style="display:flex;flex-wrap:wrap;gap:6px"></div></div>`;
  let ok = 0, bad = [], done = 0;
  const fin = () => { $("ckSum").textContent = `OK ${ok} / ${ALL.length} · lipsă ${bad.length}`; $("ckBad").textContent = bad.join("\n"); };
  for (const x of ALL){
    const im = new Image(); im.width = 64; im.height = 64; im.style.objectFit = "contain"; im.title = x.i;
    im.onload = () => { ok++; done++; if (done === ALL.length) fin(); };
    im.onerror = () => { bad.push(x.i + "  " + PIC(x.i)); done++; if (done === ALL.length) fin(); };
    im.src = PIC(x.i); $("ckGrid").appendChild(im);
  }
  setTimeout(fin, 20000);
}
if (linkCode()) { VIEW = location.hash; startPlayer(linkCode().toUpperCase()); }
else if (location.hash === "#verifica") asHost(showCheck);
else if (location.hash === "#tv") { VIEW = "#tv"; asHost(startHost); }
else if (location.hash === "#jucator") { VIEW = "#jucator"; startPlayer(); }
else if (location.hash === "#telefon") { VIEW = "#telefon"; asHost(startPhoneHost); }
