// Live connection between the host and the phones.
// ---------- live connection host <-> phones ----------
// On claude.ai: the "room" capability. On any other site (GitHub Pages etc.): MQTT over secure WebSocket
// (free public brokers, no account). Works on any network, including mobile data, Android and iPhone.
const IN_CLAUDE = !!(window.claude && typeof window.claude.use === "function");
const roomP = IN_CLAUDE ? window.claude.use("room").catch(() => null) : Promise.resolve(null);
// small on-screen connection status (helps debugging at a party)
const NET = {clients:[], rx:0};
function netShow(){
  const ok = NET.clients.filter(c => c.connected).length;
  const t = !NET.clients.length ? "" : ok ? `Conectat la ${ok} din ${NET.clients.length} servere.` : `Nu ne putem conecta la niciun server. Verificați internetul.${NET.err ? " (" + NET.err + ")" : ""}`;
  document.querySelectorAll(".netInfo").forEach(el => { el.textContent = t; });
}
setInterval(netShow, 2000);
// The first one uses port 443 (like any website), so it passes any network; the others are fallbacks.
const BROKERS = [
  {url:"wss://public.cloud.shiftr.io", opts:{username:"public", password:"public"}},
  {url:"wss://broker.hivemq.com:8884/mqtt", opts:{}},
  {url:"wss://broker.emqx.io:8084/mqtt", opts:{}}
];
function loadMQTT(){
  if (window.mqtt) return Promise.resolve(true);
  return new Promise(res => {
    const sc = document.createElement("script");
    sc.src = "https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js";
    // pinned file hash: a changed copy on the CDN is refused
    sc.integrity = "sha256-sIin+QRd9OR428N49BElBm5D2cYCdV7kxc2g8+k4C6A=";
    sc.crossOrigin = "anonymous";
    sc.onload = () => res(!!window.mqtt); sc.onerror = () => res(false);
    document.head.appendChild(sc);
  });
}
// Mimics the interface the game uses: presence(patch) + onPeers(cb) + leave()
// Connects to all brokers at once; messages from any of them are fine (the full state is always sent).
function mqttRoom(code, asHost){
  return new Promise(resolve => {
    const base = "catcosta-ro-v2/" + code.toUpperCase();
    const me = "c" + Math.random().toString(36).slice(2, 12);
    const myTopic = asHost ? base + "/host" : base + "/p/" + me;
    let mine = {}, cbs = [], others = {}, resolved = false, api = null;
    const emit = () => { const peers = [{sameTab:true, presence:mine, updatedAt:Date.now()}].concat(Object.values(others)); cbs.forEach(f => f({peers})); };
    const send = c => { try { if (c.connected) c.publish(myTopic, JSON.stringify({p:mine}), {qos:0, retain:asHost}); } catch(e){} };
    api = {
      presence(patch){ Object.assign(mine, patch); clients.forEach(send); return Promise.resolve(); },
      onPeers(cb){ cbs.push(cb); setTimeout(emit, 0); return () => {}; },
      leave(){ clearInterval(iv); clients.forEach(c => { try { if (!asHost && c.connected) c.publish(myTopic, JSON.stringify({bye:1})); c.end(true); } catch(e){} }); return Promise.resolve(); }
    };
    NET.clients = [];
    const clients = BROKERS.map(b => {
      const c = window.mqtt.connect(b.url, Object.assign({clientId: me + Math.random().toString(36).slice(2, 6), reconnectPeriod: 3000, connectTimeout: 10000, clean: true, keepalive: 30}, b.opts));
      c.on("connect", () => {
        c.subscribe(asHost ? base + "/p/+" : base + "/host");
        send(c);
      });
      c.on("message", (topic, buf) => {
        let d; try { const txt = typeof buf === "string" ? buf : new TextDecoder().decode(buf); d = JSON.parse(txt); } catch(e){ return; }
        NET.rx++;
        if (!d || typeof d !== "object") return;
        const id = asHost ? topic.split("/").pop() : "host";
        if (d.bye){ delete others[id]; emit(); return; }
        if (!d.p || typeof d.p !== "object") return;
        others[id] = {sameTab:false, presence:d.p, updatedAt:Date.now()};
        emit();
      });
      c.on("error", e => { NET.err = (b.url.split("/")[2] || "") + ": " + String(e && e.message || e).slice(0, 80); netShow(); });
      c.on("close", () => netShow());
      c.on("connect", () => netShow());
      return c;
    });
    NET.clients = clients;
    // heartbeat: everyone resends their state; the host drops players silent for 25 s
    const iv = setInterval(() => {
      clients.forEach(send);
      if (asHost){
        const now = Date.now(); let ch = false;
        for (const k in others) if (now - others[k].updatedAt > 25000){ delete others[k]; ch = true; }
        if (ch) emit();
      }
    }, 5000);
    // never give up: the MQTT client retries by itself every 3 s
    resolve(api);
  });
}
async function joinRoom(code, asHost){
  if (!IN_CLAUDE){
    if (!(await loadMQTT())) return null;
    return mqttRoom(code, asHost);
  }
  const r = await roomP;
  if (!r) return null;
  try { return await r.join("pret-" + code.toLowerCase()); } catch(e){ return r; }
}
