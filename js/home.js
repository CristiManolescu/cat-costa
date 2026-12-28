// Properties: the photo viewer and the property card, shared by the TV and the phones.

// ---------- what the phones get about a property (never the price) ----------
// The first four facts are shown large, the rest as a list.
const isEx = x => HOMES_ARE_EX && !x.rent;   // only the homes for sale have examples
function homeState(x){
  const h = x.h, m2 = v => v ? `${v.toLocaleString("ro-RO")} m²` : "";
  const facts = [
    ["Suprafață utilă", m2(h.mp)], ["Camere", h.rooms], ["Etaj", h.floor], ["Regim de înălțime", h.levels], ["An construcție", h.year],
    ["Teren", m2(h.land)], ["Suprafață construită", m2(h.mpc)], ["Băi", h.baths], ["Compartimentare", h.layout], ["Mobilare", h.furn],
    ["Încălzire", h.heat], ["Balcon / terasă", h.balc], ["Parcare", h.park], ["Clasă energetică", h.energy]
  ].filter(f => f[1]).map(f => [f[0], String(f[1])]);
  return {pics: h.pics.slice(0, 20), facts, d: (h.d || "").slice(0, 1500), ex: isEx(x) ? 1 : 0};
}
// sent only with the price
function homeReveal(x){
  const h = x.h;
  return {ppm: h.mp ? Math.round(h.p / h.mp) : 0, url: h.url || "", src: isEx(x) ? "exemplu, preț inventat" : (h.src || ""), ex: isEx(x) ? 1 : 0};
}

// ---------- photo viewer: swipe, arrows, keyboard, full screen; on the TV also thumbnails and a slideshow ----------
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
function galleryHTML(pics, name, o){
  o = o || {};
  const many = pics.length > 1;
  return `<div class="gal${o.big ? " big" : ""}" role="group" aria-label="Poze, ${esc(name)}">
    <div class="gview">
      <div class="gtrack" tabindex="-1">${pics.map((u, j) => `<button type="button" class="gslide" aria-label="Mărește poza ${j+1}"><img src="${esc(u)}" alt="${esc(name)}, poza ${j+1}"${j > 1 ? ' loading="lazy"' : ""}></button>`).join("")}</div>
      ${many ? `<button type="button" class="gnav gprev" aria-label="Poza anterioară"></button><button type="button" class="gnav gnext" aria-label="Poza următoare"></button>` : ""}
      <span class="gcount" aria-live="off"></span>
      ${many && o.slideshow ? `<button type="button" class="gplay"></button>` : ""}
    </div>
    ${many && o.thumbs ? `<div class="gthumbs">${pics.map((u, j) => `<button type="button" aria-label="Poza ${j+1}"><img src="${esc(u)}" alt=""></button>`).join("")}</div>` : ""}
  </div>`;
}
let galActive = null;   // the viewer that the arrow keys move
function bindGallery(root, o){
  o = o || {};
  const track = root.querySelector(".gtrack"), strip = root.querySelector(".gthumbs"), play = root.querySelector(".gplay");
  const slides = () => [...track.children], thumbs = () => strip ? [...strip.children] : [];
  let at = o.start || 0, iv = null;
  const mark = () => {
    const n = slides().length;
    root.querySelector(".gcount").textContent = n ? `${at + 1} / ${n}` : "";
    root.classList.toggle("one", n < 2);
    thumbs().forEach((t, j) => {
      if (j === at) t.setAttribute("aria-current", "true"); else t.removeAttribute("aria-current");
      if (j === at) strip.scrollTo({left: t.offsetLeft - (strip.clientWidth - t.clientWidth)/2, behavior: calm.matches ? "auto" : "smooth"});
    });
  };
  const go = (j, jump) => {
    const n = slides().length; if (!n) return;
    at = (j + n) % n;
    track.scrollTo({left: at * track.clientWidth, behavior: jump || calm.matches ? "instant" : "smooth"});
    mark();
  };
  const stop = () => { clearInterval(iv); iv = null; if (play){ play.textContent = "Pornește derularea"; play.classList.remove("on"); } };
  const start = () => {
    stop();
    iv = setInterval(() => { if (!root.isConnected) return clearInterval(iv); if (!document.hidden && !$("viewer")) go(at + 1); }, 5000);
    play.textContent = "Oprește derularea"; play.classList.add("on");
  };
  // swiping: the photo in view is the nearest one once the movement settles
  let settle = 0;
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => { const j = Math.round(track.scrollLeft / (track.clientWidth || 1)); if (j !== at && j < slides().length){ at = j; mark(); } }, 90);
  }, {passive:true});
  track.addEventListener("pointerdown", stop); track.addEventListener("wheel", stop, {passive:true});
  const step = d => { stop(); go(at + d); };
  root.querySelectorAll(".gnav").forEach(b => b.onclick = () => step(b.classList.contains("gnext") ? 1 : -1));
  if (strip) strip.onclick = e => { const j = thumbs().indexOf(e.target.closest("button")); if (j >= 0){ stop(); go(j); } };
  if (play) play.onclick = () => iv ? stop() : start();
  track.onclick = e => {
    const j = slides().indexOf(e.target.closest(".gslide"));
    if (j < 0 || o.big) return;
    stop(); openViewer(slides().map(s => s.querySelector("img").src), o.name || "", j, k => go(k, true));
  };
  // listings expire: a photo that no longer loads is taken out
  track.querySelectorAll("img").forEach(im => im.addEventListener("error", () => {
    const s = im.closest(".gslide"), j = slides().indexOf(s); if (j < 0) return;
    s.remove(); if (strip) thumbs()[j].remove();
    if (!slides().length) root.querySelector(".gview").innerHTML = `<p class="gnone">Pozele nu mai sunt disponibile.</p><span class="gcount"></span>`;
    else { if (at > j || at >= slides().length) at--; go(Math.max(0, at), true); }
  }));
  // keep the same photo in view when the screen turns or the window changes size
  new ResizeObserver(() => { track.scrollTo({left: at * track.clientWidth, behavior:"instant"}); }).observe(track);
  go(at, true);
  if (play){ if (calm.matches) stop(); else start(); }
  galActive = {root, step, at: () => at};
  return galActive;
}
// full screen, over the page
function openViewer(pics, name, j, onClose){
  closeViewer();
  const back = galActive, d = document.createElement("dialog");
  d.id = "viewer"; d.setAttribute("aria-label", "Poze pe tot ecranul");
  d.innerHTML = `${galleryHTML(pics, name, {big:true})}<button type="button" class="gclose">Închide</button>`;
  document.body.appendChild(d);
  d.showModal();
  const g = bindGallery(d.querySelector(".gal"), {big:true, start:j});
  d.querySelector(".gclose").onclick = () => d.close();
  d.onclose = () => { const k = g.at(); d.remove(); if (galActive === g) galActive = back; if (back && back.root.isConnected) onClose(k); };
}
// a new round or the reveal closes the full-screen photos
function closeViewer(){ const d = $("viewer"); if (d) d.close(); }
document.addEventListener("keydown", e => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  if (!galActive || !galActive.root.isConnected || (e.target.closest && e.target.closest("input,select,textarea"))) return;
  e.preventDefault(); galActive.step(e.key === "ArrowRight" ? 1 : -1);
});

// ---------- property card ----------
const exBadge = h => h.ex ? `<span class="exb">Exemplu, nu e un anunț real</span>` : "";
function homeHTML(h, name, place, tv){
  const big = h.facts.slice(0, 4), rest = h.facts.slice(4);
  return `<article class="home${tv ? " tv" : ""}">
    ${galleryHTML(h.pics, name, {thumbs:tv, slideshow:tv})}
    <div class="hinfo">
      ${exBadge(h)}
      <h2>${esc(name)}</h2>
      <p class="hplace">${esc(place)}</p>
      <dl class="hbig">${big.map(f => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join("")}</dl>
      ${rest.length ? `<dl class="hrest">${rest.map(f => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join("")}</dl>` : ""}
    </div>
    ${h.d ? `<div class="hdesc"><h3>Descriere</h3><p class="clamp">${esc(h.d)}</p><button type="button" class="more" aria-expanded="false">Citește toată descrierea</button></div>` : ""}
  </article>`;
}
function bindHome(root, name){
  bindGallery(root.querySelector(".gal"), {name});
  const p = root.querySelector(".hdesc p"), b = root.querySelector(".more");
  if (!p) return;
  // the button shows only when the text is actually cut
  const fit = () => { if (p.classList.contains("clamp")) b.classList.toggle("hide", p.scrollHeight <= p.clientHeight + 2); };
  new ResizeObserver(fit).observe(p);
  b.onclick = () => { const open = !p.classList.toggle("clamp"); b.setAttribute("aria-expanded", open); b.textContent = open ? "Arată mai puțin" : "Citește toată descrierea"; };
}
// after the reveal: price per m² and where it comes from
const homePpm = h => h.ppm ? `<div class="ppm">${eur(h.ppm)} pe m² util</div>` : "";
const homeSrc = h => `${esc(h.src || "anunț imobiliar")}${h.url ? `. <a href="${esc(h.url)}" target="_blank" rel="noopener noreferrer">Vezi anunțul</a>` : ""}`;
