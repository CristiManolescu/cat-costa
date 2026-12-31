// Light/dark mode. Loaded in <head> as a plain script (see vite.config.ts), before the page is drawn,
// so it never flashes in the wrong colours. It can't import other files.
// Until the user presses the button, the system setting is used; after that, always the user's saved choice.
(() => {
  type Mode = "light" | "dark";
  const KEY = "cc-theme", root = document.documentElement;
  const sys = window.matchMedia("(prefers-color-scheme: dark)");
  const load = (): Mode | null => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : null; } catch { return null; } };
  const NAMES = {light:"Luminos", dark:"Întunecat"};
  const ICONS = {
    light: `<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>`,
    dark: `<path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2z"/>`
  };
  let picked: Mode | null = load();   // null = the user hasn't chosen yet
  const current = (): Mode => picked || (sys.matches ? "dark" : "light");
  const other = (): Mode => current() === "dark" ? "light" : "dark";
  function apply(): void {
    root.classList.add("themeSwap");   // all colours change at once; fade() then blends the whole page
    root.dataset.theme = current();
    if (document.body) void getComputedStyle(document.body).color;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("themeSwap")));
    // the button shows the mode it switches to
    const to = other();
    for (const b of document.querySelectorAll<HTMLElement>(".themeBtn")){
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[to]}</svg>`;
      b.title = `Treci pe modul ${NAMES[to].toLowerCase()}`;
      b.setAttribute("aria-label", b.title);
    }
  }
  // Fades the whole page from one mode to the other (the time is in style.css).
  // Older browsers, and people who asked their system for less motion, get an instant change.
  function fade(): void {
    if (!("startViewTransition" in document) || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
    document.startViewTransition(apply).ready.catch(() => {});   // pressed again before the fade ended: the new one takes over
  }
  function toggle(): void {
    picked = other();
    try { localStorage.setItem(KEY, picked); } catch { /* not saved: private browsing */ }
    fade();
  }
  apply();
  document.addEventListener("DOMContentLoaded", apply);
  document.addEventListener("click", e => { if (e.target instanceof Element && e.target.closest(".themeBtn")) toggle(); });
  sys.addEventListener("change", fade);
  window.addEventListener("storage", e => { if (e.key === KEY || e.key === null) { picked = load(); apply(); } });   // other open tabs
})();
