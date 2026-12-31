// Photo check page: #verifica shows every photo in the catalog and lists the ones that don't load.
import { $ } from "./dom";
import type { PhotoCheck } from "./protocol";

export async function startCheck(): Promise<void> {
  const list = (await (await fetch("/api/photos")).json()) as PhotoCheck[];
  document.body.innerHTML = `<div style="padding:16px;background:#fff;color:#111"><h2 id="ckSum">Se verifică ${list.length} poze…</h2><div id="ckBad" style="color:#b00;white-space:pre-wrap"></div><div id="ckGrid" style="display:flex;flex-wrap:wrap;gap:6px"></div></div>`;
  const missing: string[] = [];
  let ok = 0;
  const report = (): void => {
    $("ckSum").textContent = `OK ${ok} / ${list.length} · lipsă ${missing.length}`;
    $("ckBad").textContent = missing.join("\n");
  };
  for (const { id, photo } of list){
    const im = new Image(64, 64);
    im.style.objectFit = "contain";
    im.title = id;
    im.onload = () => { ok++; report(); };
    im.onerror = () => { missing.push(`${id}  ${photo}`); report(); };
    im.src = photo;
    $("ckGrid").appendChild(im);
  }
}
