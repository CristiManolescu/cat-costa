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
// The MQTT library (MQTT.js 5.10.1, MIT) is served from this site, so no other site can run scripts here.
const loadMQTT = () => window.mqtt ? Promise.resolve(true) : loadScript("js/mqtt.min.js").then(() => !!window.mqtt, () => false);
// Mimics the interface the game uses: presence(patch) + onPeers(cb) + leave()
// Connects to all brokers at once; messages from any of them are fine (the full state is always sent).
// A host first listens for another live host on the same code (mySpk = its own signing key, so
// its own earlier game is not counted). If one is found, it sends nothing and resolves "taken".
// Anyone can send on these topics, so nothing here is trusted: the host and the phones check each message (secure.js).
const MAX_PEERS = 300, MAX_MSG = 6000;   // what a host accepts, so a flood of messages can't slow it down
const CHECK_WAIT = 1500, CHECK_MAX = 5000, LIVE_AGE = 30000;
function mqttRoom(code, asHost, mySpk){
  return new Promise(resolve => {
    const base = "catcosta-ro-v2/" + code.toUpperCase();
    const me = "c" + Math.random().toString(36).slice(2, 12);
    const myTopic = asHost ? base + "/host" : base + "/p/" + me;
    let mine = {}, cbs = [], others = Object.create(null), api = null;
    let ready = !asHost;   // a host stays silent until the code check is over
    const emit = () => { const peers = [{sameTab:true, presence:mine, updatedAt:Date.now()}].concat(Object.values(others)); cbs.forEach(f => f({peers})); };
    const send = c => { try { if (ready && c.connected) c.publish(myTopic, JSON.stringify({p:mine, t:Date.now()}), {qos:0, retain:asHost}); } catch(e){} };
    api = {
      presence(patch){ Object.assign(mine, patch); clients.forEach(send); return Promise.resolve(); },
      onPeers(cb){ cbs.push(cb); setTimeout(emit, 0); return () => {}; },
      // a player says goodbye with a secret only the host knows; a host removes its stored message (it has the players' names)
      leave(bye){ clearInterval(iv); clients.forEach(c => { try { if (c.connected) asHost ? c.publish(myTopic, "", {retain:true}) : c.publish(myTopic, JSON.stringify({bye})); c.end(); } catch(e){} }); return Promise.resolve(); }
    };
    NET.clients = [];
    // if the host disappears without leaving, the server itself removes the stored message
    const will = asHost ? {will: {topic: myTopic, payload: "", qos: 0, retain: true}} : {};
    const clients = BROKERS.map(b => {
      const c = window.mqtt.connect(b.url, Object.assign({clientId: me + Math.random().toString(36).slice(2, 6), reconnectPeriod: 3000, connectTimeout: 10000, clean: true, keepalive: 30}, will, b.opts));
      c.on("connect", () => {
        if (asHost && !ready) c.subscribe(base + "/host", () => setTimeout(finishCheck, CHECK_WAIT));
        c.subscribe(asHost ? base + "/p/+" : base + "/host");
        send(c);
      });
      c.on("message", (topic, buf, packet) => {
        if (asHost && buf.length > MAX_MSG) return;
        let d; try { const txt = typeof buf === "string" ? buf : new TextDecoder().decode(buf); d = JSON.parse(txt); } catch(e){ return; }
        NET.rx++;
        if (!d || typeof d !== "object") return;
        if (asHost && topic === base + "/host"){
          // another host on this code: live if it sent recently (or the message is not a stored old one)
          const pr = d.p || {};
          const alive = typeof d.t === "number" ? Math.abs(Date.now() - d.t) < LIVE_AGE : !(packet && packet.retain);
          if (!ready && typeof pr.spk === "string" && pr.spk !== mySpk && alive) taken();
          return;
        }
        const id = asHost ? topic.split("/").pop() : "host";
        if (d.bye){ if (asHost) cbs.forEach(f => f({peers:[], bye:d.bye})); return; }
        if (!d.p || typeof d.p !== "object") return;
        if (!others[id] && Object.keys(others).length >= MAX_PEERS) return;
        others[id] = {sameTab:false, presence:d.p, updatedAt:Date.now()};
        emit();
      });
      c.on("error", e => { NET.err = (b.url.split("/")[2] || "") + ": " + String(e && e.message || e).slice(0, 80); netShow(); });
      c.on("close", () => netShow());
      c.on("connect", () => netShow());
      return c;
    });
    NET.clients = clients;
    let done = false;
    function finishCheck(){
      if (done) return; done = true; ready = true;
      clients.forEach(c => { try { if (asHost) c.unsubscribe(base + "/host"); } catch(e){} send(c); });
      resolve(api);
    }
    function taken(){
      if (done) return; done = true;
      clearInterval(iv);
      clients.forEach(c => { try { c.end(); } catch(e){} });   // a clean goodbye, so the other host's stored message stays
      NET.clients = [];
      resolve("taken");
    }
    // heartbeat: everyone resends their state; the host drops players silent for 25 s
    const iv = setInterval(() => {
      clients.forEach(send);
      if (asHost){
        const now = Date.now(); let ch = false;
        for (const k in others) if (now - others[k].updatedAt > 25000){ delete others[k]; ch = true; }
        if (ch) emit();
      }
    }, 5000);
    // never give up: the MQTT client retries by itself every 3 s.
    // Players start at once; a host waits for the check (or starts anyway if no server answers in time).
    if (asHost) setTimeout(finishCheck, CHECK_MAX); else { done = true; resolve(api); }
  });
}
async function joinRoom(code, asHost, mySpk){
  if (!IN_CLAUDE){
    if (!(await loadMQTT())) return null;
    return mqttRoom(code, asHost, mySpk);
  }
  const r = await roomP;
  if (!r) return null;
  try { return await r.join("pret-" + code.toLowerCase()); } catch(e){ return r; }
}
