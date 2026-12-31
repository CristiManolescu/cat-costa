// The invite: a link and QR code that open the game with the code filled in.
import qrcode from "qrcode-generator";
import { $, esc } from "./dom";

const base = (): string => location.host + location.pathname.replace(/\/(index\.html)?$/, "");
export const siteText = (): string => `<b>${esc(base())}</b>`;
const joinUrl = (code: string): string => `${location.protocol}//${base()}/#joc=${code}`;

function qrSVG(text: string): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="Cod QR pentru intrarea în joc" shape-rendering="crispEdges"><path fill="#000" d="${d}"/></svg>`;
}

export const shareHTML = (code: string): string =>
  `<div class="share">${qrSVG(joinUrl(code))}<p class="small">Scanează ca să intri direct</p><button type="button" class="ghost" id="shBtn">Trimite linkul</button><p class="small" id="shMsg" role="status"></p></div>`;

export function bindShare(code: string): void {
  $("shBtn").onclick = async () => {
    const url = joinUrl(code), msg = $("shMsg");
    if ("share" in navigator) {
      try {
        await navigator.share({ url }); // only the link, so "Copy" gives a clean link
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed by the user
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      msg.textContent = "Link copiat. Trimite-l jucătorilor.";
    } catch {
      msg.textContent = url; // can't copy here: show it
    }
  };
}
