// Properties: the photo viewer and the property card, shared by the TV and the phones.
import { esc, find } from "./dom";
import { eur } from "./money";
import type { HomeDetails, HomeReveal } from "./protocol";

// ---------- photo viewer: swipe, arrows, keyboard, full screen; on the TV also thumbnails and a slideshow ----------
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
interface Look { big?: boolean; slideshow?: boolean; thumbs?: boolean }
function galleryHTML(pics: string[], name: string, o: Look): string {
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
interface Gallery { root: Element; step(d: number): void; at(): number }
let galActive: Gallery | null = null;   // the viewer that the arrow keys move
/** `root` is always a gallery made by galleryHTML, so its parts are there. */
const part = (root: Element, selector: string): HTMLElement => {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`${selector} is missing`);
  return el;
};
function bindGallery(root: Element, o: { big?: boolean; start?: number; name?: string }): Gallery {
  const track = part(root, ".gtrack"), strip = root.querySelector<HTMLElement>(".gthumbs"), play = root.querySelector<HTMLElement>(".gplay");
  const slides = (): Element[] => [...track.children];
  const thumbs = (): HTMLElement[] => strip ? [...strip.querySelectorAll("button")] : [];
  let at = o.start || 0, iv = 0;
  const mark = (): void => {
    const n = slides().length;
    part(root, ".gcount").textContent = n ? `${at + 1} / ${n}` : "";
    root.classList.toggle("one", n < 2);
    thumbs().forEach((t, j) => {
      if (j === at) t.setAttribute("aria-current", "true"); else t.removeAttribute("aria-current");
      if (j === at) strip?.scrollTo({left: t.offsetLeft - (strip.clientWidth - t.clientWidth) / 2, behavior: calm.matches ? "auto" : "smooth"});
    });
  };
  const go = (j: number, jump = false): void => {
    const n = slides().length; if (!n) return;
    at = (j + n) % n;
    track.scrollTo({left: at * track.clientWidth, behavior: jump || calm.matches ? "instant" : "smooth"});
    mark();
  };
  const stop = (): void => { clearInterval(iv); iv = 0; if (play){ play.textContent = "Pornește derularea"; play.classList.remove("on"); } };
  const start = (): void => {
    stop();
    if (!play) return;
    iv = window.setInterval(() => { if (!root.isConnected) clearInterval(iv); else if (!document.hidden && !find("viewer")) go(at + 1); }, 5000);
    play.textContent = "Oprește derularea"; play.classList.add("on");
  };
  // swiping: the photo in view is the nearest one once the movement settles
  let settle = 0;
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = window.setTimeout(() => { const j = Math.round(track.scrollLeft / (track.clientWidth || 1)); if (j !== at && j < slides().length){ at = j; mark(); } }, 90);
  }, {passive:true});
  track.addEventListener("pointerdown", stop); track.addEventListener("wheel", stop, {passive:true});
  const step = (d: number): void => { stop(); go(at + d); };
  for (const b of root.querySelectorAll<HTMLElement>(".gnav")) b.onclick = () => step(b.classList.contains("gnext") ? 1 : -1);
  if (strip) strip.onclick = e => { const j = thumbs().findIndex(t => t.contains(e.target as Node)); if (j >= 0){ stop(); go(j); } };
  if (play) play.onclick = () => iv ? stop() : start();
  track.onclick = e => {
    const j = slides().findIndex(s => s.contains(e.target as Node));
    if (j < 0 || o.big) return;
    stop(); openViewer([...track.querySelectorAll("img")].map(i => i.src), o.name || "", j, k => go(k, true));
  };
  // listings expire: a photo that no longer loads is taken out
  track.querySelectorAll("img").forEach(im => im.addEventListener("error", () => {
    const s = im.closest(".gslide"), j = s ? slides().indexOf(s) : -1; if (!s || j < 0) return;
    s.remove(); thumbs()[j]?.remove();
    if (!slides().length) part(root, ".gview").innerHTML = `<p class="gnone">Pozele nu mai sunt disponibile.</p><span class="gcount"></span>`;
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
function openViewer(pics: string[], name: string, j: number, onClose: (k: number) => void): void {
  closeViewer();
  const back = galActive, d = document.createElement("dialog");
  d.id = "viewer"; d.setAttribute("aria-label", "Poze pe tot ecranul");
  d.innerHTML = `${galleryHTML(pics, name, {big:true})}<button type="button" class="gclose">Închide</button>`;
  document.body.appendChild(d);
  d.showModal();
  const g = bindGallery(part(d, ".gal"), {big:true, start:j});
  part(d, ".gclose").onclick = () => d.close();
  d.onclose = () => { const k = g.at(); d.remove(); if (galActive === g) galActive = back; if (back && back.root.isConnected) onClose(k); };
}
// a new round or the reveal closes the full-screen photos
export function closeViewer(): void { find<HTMLDialogElement>("viewer")?.close(); }
document.addEventListener("keydown", e => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  if (!galActive || !galActive.root.isConnected || (e.target instanceof Element && e.target.closest("input,select,textarea"))) return;
  e.preventDefault(); galActive.step(e.key === "ArrowRight" ? 1 : -1);
});

// ---------- property card ----------
const exBadge = (h: HomeDetails): string => h.example ? `<span class="exb">Exemplu, nu e un anunț real</span>` : "";
export function homeHTML(h: HomeDetails, name: string, place: string, tv: boolean): string {
  const big = h.facts.slice(0, 4), rest = h.facts.slice(4);
  return `<article class="home${tv ? " tv" : ""}">
    ${galleryHTML(h.photos, name, {thumbs:tv, slideshow:tv})}
    <div class="hinfo">
      ${exBadge(h)}
      <h2>${esc(name)}</h2>
      <p class="hplace">${esc(place)}</p>
      <dl class="hbig">${big.map(f => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join("")}</dl>
      ${rest.length ? `<dl class="hrest">${rest.map(f => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join("")}</dl>` : ""}
    </div>
    ${h.description ? `<div class="hdesc"><h3>Descriere</h3><p class="clamp">${esc(h.description)}</p><button type="button" class="more" aria-expanded="false">Citește toată descrierea</button></div>` : ""}
  </article>`;
}
export function bindHome(root: Element, name: string): void {
  bindGallery(part(root, ".gal"), {name});
  const p = root.querySelector<HTMLElement>(".hdesc p"), b = root.querySelector<HTMLElement>(".more");
  if (!p || !b) return;
  // the button shows only when the text is actually cut
  const fit = (): void => { if (p.classList.contains("clamp")) b.classList.toggle("hide", p.scrollHeight <= p.clientHeight + 2); };
  new ResizeObserver(fit).observe(p);
  b.onclick = () => { const open = !p.classList.toggle("clamp"); b.setAttribute("aria-expanded", String(open)); b.textContent = open ? "Arată mai puțin" : "Citește toată descrierea"; };
}
// after the reveal: price per m² and where it comes from
export const homePerMeter = (h: HomeReveal): string => h.pricePerMeter ? `<div class="ppm">${eur(h.pricePerMeter)} pe m² util</div>` : "";
export const homeSource = (source: string, h: HomeReveal): string =>
  `${esc(source)}${h.url ? `. <a href="${esc(h.url)}" target="_blank" rel="noopener noreferrer">Vezi anunțul</a>` : ""}`;
