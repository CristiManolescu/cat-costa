// Small helpers shared by every screen.

/** An element that is always on the page (index.html) or was just drawn. */
export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = find<T>(id);
  if (!el) throw new Error(`#${id} is missing`);
  return el;
}
/** An element that may not be there. */
export const find = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Makes text safe inside HTML. Everything that isn't written in this code goes through it. */
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

export function show(section: "home" | "host" | "player"): void {
  for (const id of ["home", "host", "player"]) $(id).classList.toggle("hide", id !== section);
}

const drawn = new WeakMap<Element, string>();
/**
 * Redraws an element only if its HTML changed, and returns whether it did (then the buttons need their
 * actions again). The field in use, typed text and an open dropdown stay as they were.
 */
export function draw(el: Element, html: string): boolean {
  if (drawn.get(el) === html && el.hasChildNodes()) return false;
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && el.contains(active) ? active.id : "";
  const range = active instanceof HTMLInputElement && focused && active.type === "text" ? [active.selectionStart, active.selectionEnd] as const : null;
  const typed = new Map([...el.querySelectorAll<HTMLInputElement>("input[id]")].map((i) => [i.id, i.value]));
  const open = [...el.querySelectorAll("details[open][id]")].map((d) => d.id);
  el.innerHTML = html;
  drawn.set(el, html);
  for (const input of el.querySelectorAll<HTMLInputElement>("input[id]")) input.value = typed.get(input.id) ?? input.value;
  for (const id of open) find(id)?.setAttribute("open", "");
  if (focused) {
    const again = find<HTMLInputElement>(focused);
    again?.focus({ preventScroll: true });
    if (range) again?.setSelectionRange(...range);
  }
  return true;
}

/** Saved on this device. Private browsing may refuse; then nothing is remembered. */
export const store = {
  get<T>(key: string): Partial<T> | null {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      return v && typeof v === "object" ? (v as Partial<T>) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* not saved */ }
  },
};
