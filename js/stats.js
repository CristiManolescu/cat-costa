// Statistics, without cookies or anything saved on the device.
// Only on the live site, so local tests and copies of the game aren't counted.
const LIVE = location.hostname === "catcostapretul.ro";

// Games counter: the host's device reports that a game started or finished; worker/index.js adds it to the day's totals.
// If it fails, the game goes on.
function countGame(event, players){
  if (!LIVE) return;
  try {
    fetch("/api/game", {method:"POST", keepalive:true, headers:{"content-type":"application/json"},
      body: JSON.stringify({event, screen: PHONE ? "phones" : "tv", category: G.cat, mode: G.mode, players})}).catch(() => {});
  } catch(e){}
}

// Visits: Cloudflare Web Analytics.
// The token only says which site the visit belongs to; the statistics are visible only in the owner's Cloudflare account.
if (LIVE) window.addEventListener("load", () => {
  const s = document.createElement("script");
  s.type = "module";
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  // spa:false = one view per page load; the script drops everything after # (game codes) from the address
  s.dataset.cfBeacon = JSON.stringify({token:"1286e492c0084a54807d16515e6ccd93", spa:false});
  document.head.appendChild(s);
});
