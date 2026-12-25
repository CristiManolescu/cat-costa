// Light/dark mode. Loaded in <head>, before the page is drawn, so it never flashes in the wrong colours.
// "auto" follows the system setting (also while the page is open); the button cycles through the modes.
(() => {
  const KEY = "cc-theme", root = document.documentElement;
  const sys = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  const sysTheme = () => sys && sys.matches ? "dark" : "light";
  const load = () => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "auto"; } catch(e){ return "auto"; } };
  const NAMES = {auto:"Automat", light:"Luminos", dark:"Întunecat"};
  const ICONS = {
    auto: `<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>`,
    light: `<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>`,
    dark: `<path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2z"/>`
  };
  let mode = load();
  function apply(){
    root.classList.add("themeSwap");   // all colours change at once, without the buttons' hover fade
    root.dataset.theme = mode === "auto" ? sysTheme() : mode;
    if (document.body) getComputedStyle(document.body).color;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("themeSwap")));
    for (const b of document.querySelectorAll(".themeBtn")){
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[mode]}</svg><span>${NAMES[mode]}</span>`;
      b.title = "Aspect: " + NAMES[mode].toLowerCase();
      b.setAttribute("aria-label", b.title + ". Schimbă aspectul");
    }
  }
  // the first press from "auto" always gives the opposite look, so it visibly does something
  function next(){
    const same = sysTheme(), other = same === "dark" ? "light" : "dark";
    mode = mode === "auto" ? other : mode === other ? same : "auto";
    try { if (mode === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, mode); } catch(e){}
    apply();
  }
  apply();
  document.addEventListener("DOMContentLoaded", apply);
  document.addEventListener("click", e => { if (e.target.closest && e.target.closest(".themeBtn")) next(); });
  if (sys) sys.addEventListener ? sys.addEventListener("change", apply) : sys.addListener(apply);
  window.addEventListener("storage", e => { if (e.key === KEY || e.key === null) { mode = load(); apply(); } });   // other open tabs
})();
