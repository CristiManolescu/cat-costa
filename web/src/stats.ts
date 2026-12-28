// Visits: Cloudflare Web Analytics, without cookies or anything saved on the device.
// Only on the live site, so local tests and copies of the game aren't counted.
// The token only says which site the visit belongs to; the statistics are visible only in the owner's Cloudflare account.
// Games are counted by the server (api/worker/src/stats.rs).
export function countVisits(): void {
  if (location.hostname !== "catcostapretul.ro") return;
  window.addEventListener("load", () => {
    const s = document.createElement("script");
    s.type = "module";
    s.src = "https://static.cloudflareinsights.com/beacon.min.js";
    // spa:false = one view per page load; the script drops everything after # (game codes) from the address
    s.dataset.cfBeacon = JSON.stringify({ token: "1286e492c0084a54807d16515e6ccd93", spa: false });
    document.head.appendChild(s);
  });
}
