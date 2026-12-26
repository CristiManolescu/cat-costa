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
const linkInfo = () => location.hash.match(/^#joc=([a-z]{4})(?:-([\w-]{12}))?$/i);   // invite link: #joc=ABCD-<fingerprint of the host's key>
$("goPlayer").onclick = () => { VIEW = "#jucator"; location.hash = "jucator"; startPlayer(); };
$("goPhone").onclick = () => { VIEW = "#telefon"; location.hash = "telefon"; asHost(startPhoneHost); };
$("goSolo").onclick = () => { VIEW = "#singur"; location.hash = "singur"; asHost(() => startSolo(false)); };
function goHome(){
  try { if (hRoom && hRoom.leave) hRoom.leave().catch(()=>{}); } catch(e){}
  try { leaveRoom(); } catch(e){}
  // a moment for the goodbye to be sent before the page reloads
  setTimeout(() => { if (location.hash) location.hash = ""; else location.reload(); }, 150);
}
$("hBack").onclick = goHome;
$("pHome").onclick = goHome;
window.addEventListener("hashchange", () => { if (location.hash !== VIEW) location.reload(); });
// if an external photo fails to load, hide the alt text
document.addEventListener("error", e => { const t = e.target; if (t && t.tagName === "IMG" && !location.hash.includes("verifica")) { t.alt = ""; t.style.opacity = "0"; } }, true);
// photo check page: index.html#verifica
function showCheck(){
  // every photo of every product; a property has several
  const LIST = ALL.flatMap(x => x.re ? x.h.pics.map((u, j) => [`${x.i} (${j+1})`, u]) : [[x.i, PIC(x.i)]]);
  document.body.innerHTML = `<div style="padding:16px;background:#fff;color:#111"><h2 id="ckSum">Se verifică ${LIST.length} poze…</h2><div id="ckBad" style="color:#b00;white-space:pre-wrap"></div><div id="ckGrid" style="display:flex;flex-wrap:wrap;gap:6px"></div></div>`;
  let ok = 0, bad = [], done = 0;
  const fin = () => { $("ckSum").textContent = `OK ${ok} / ${LIST.length} · lipsă ${bad.length}`; $("ckBad").textContent = bad.join("\n"); };
  for (const [id, url] of LIST){
    const im = new Image(); im.width = 64; im.height = 64; im.style.objectFit = "contain"; im.title = id;
    im.onload = () => { ok++; done++; if (done === LIST.length) fin(); };
    im.onerror = () => { bad.push(id + "  " + url); done++; if (done === LIST.length) fin(); };
    im.src = url; $("ckGrid").appendChild(im);
  }
  setTimeout(fin, 20000);
}
if (linkInfo()) { VIEW = location.hash; startPlayer(linkInfo()[1].toUpperCase(), linkInfo()[2]); }
else if (location.hash === "#verifica") asHost(showCheck);
else if (location.hash === "#tv") { VIEW = "#tv"; asHost(startHost); }
else if (location.hash === "#jucator") { VIEW = "#jucator"; startPlayer(); }
else if (location.hash === "#singur") { VIEW = "#singur"; asHost(() => startSolo(true)); }
else if (location.hash === "#telefon") { VIEW = "#telefon"; asHost(startPhoneHost); }
