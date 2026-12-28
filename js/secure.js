// Fair play over a public connection.
// The phones and the host talk through public MQTT brokers, where anyone who knows the game code
// can listen and send messages. So:
// - each guess is encrypted for the host only (ECDH P-256 + AES-GCM): other players can't read it;
// - each player proves it is the same player with a secret token inside the encrypted message,
//   so nobody can send guesses or a name in someone else's place;
//   The id and token are new for every game code, so the host of one game can't use them in another;
// - the host signs every message (ECDSA P-256). The invite link and QR code contain a fingerprint of the host's key,
//   so phones accept only that host. With a typed code, phones trust only the host they saw first.
const SEC = (() => {
  const subtle = window.crypto && crypto.subtle;
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const unb = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const enc = new TextEncoder(), dec = new TextDecoder();
  const DH = {name:"ECDH", namedCurve:"P-256"};
  const SG = {name:"ECDSA", namedCurve:"P-256"};
  const SIG = {name:"ECDSA", hash:"SHA-256"};
  // AES key shared by one player and the host
  const shared = (priv, pubB64) => subtle.importKey("raw", unb(pubB64), DH, false, [])
    .then(pub => subtle.deriveKey({name:"ECDH", public:pub}, priv, {name:"AES-GCM", length:256}, false, ["encrypt", "decrypt"]));
  const pubOf = async (jwk, alg, uses) => b64(await subtle.exportKey("raw",
    await subtle.importKey("jwk", {kty:"EC", crv:"P-256", x:jwk.x, y:jwk.y, ext:true}, alg, true, uses)));
  const cached = (map, k, make) => {
    if (!map.has(k)){ if (map.size > 200) map.clear(); map.set(k, make().catch(e => { map.delete(k); throw e; })); }
    return map.get(k);
  };
  // short fingerprint of a host's signing key, for the invite link
  const fp = async spk => b64(await subtle.digest("SHA-256", enc.encode(spk))).slice(0, 12).replace(/\+/g, "-").replace(/\//g, "_");
  return {
    ok: !!subtle,
    fp,
    token: () => b64(crypto.getRandomValues(new Uint8Array(16))),
    // Host keys are kept with the saved game, so reloading the TV keeps the same identity.
    async host(saved){
      let jwk = saved;
      if (!jwk || !jwk.e || !jwk.s){
        const e = await subtle.generateKey(DH, true, ["deriveKey"]);
        const s = await subtle.generateKey(SG, true, ["sign", "verify"]);
        jwk = {e: await subtle.exportKey("jwk", e.privateKey), s: await subtle.exportKey("jwk", s.privateKey)};
      }
      const ePriv = await subtle.importKey("jwk", jwk.e, DH, false, ["deriveKey"]);
      const sPriv = await subtle.importKey("jwk", jwk.s, SG, false, ["sign"]);
      const keys = new Map(), spk = await pubOf(jwk.s, SG, ["verify"]);
      return {
        jwk,
        k: await pubOf(jwk.e, DH, []),
        spk,
        fp: await fp(spk),
        sign: async text => b64(await subtle.sign(SIG, sPriv, enc.encode(text))),
        async open(pk, iv, ct){
          const key = await cached(keys, pk, () => shared(ePriv, pk));
          return JSON.parse(dec.decode(await subtle.decrypt({name:"AES-GCM", iv:unb(iv)}, key, unb(ct))));
        }
      };
    },
    async verify(spk, sig, text){
      try {
        const key = await subtle.importKey("raw", unb(spk), SG, false, ["verify"]);
        return await subtle.verify(SIG, key, unb(sig), enc.encode(text));
      } catch(e){ return false; }
    },
    // A player gets a fresh key pair on every page load.
    async player(){
      const kp = await subtle.generateKey(DH, false, ["deriveKey"]);
      const keys = new Map();
      return {
        pk: b64(await subtle.exportKey("raw", kp.publicKey)),
        async seal(hostK, obj){
          const key = await cached(keys, hostK, () => shared(kp.privateKey, hostK));
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const ct = await subtle.encrypt({name:"AES-GCM", iv}, key, enc.encode(JSON.stringify(obj)));
          return {iv: b64(iv), ct: b64(ct)};
        }
      };
    }
  };
})();

// Everything a phone shows comes from the host's message: keep only expected fields and types.
const numOr = (x, d) => (typeof x === "number" && isFinite(x)) ? x : d;
const strOf = (x, n) => typeof x === "string" ? x.slice(0, n) : "";
const listOf = (x, n) => Array.isArray(x) ? x.slice(0, n) : [];
const safePic = u => (typeof u === "string" && /^(img\/(homes\/)?[\w.-]+|https:\/\/[^\s"'<>]+)$/.test(u)) ? u : "";
function cleanState(s){
  if (!s || typeof s !== "object" || !["lobby", "guess", "reveal", "final"].includes(s.ph)) return null;
  const o = {id: strOf(s.id, 12), ph: s.ph, r: numOr(s.r, 0), n: numOr(s.n, 0), q: numOr(s.q, 0), k: strOf(s.k, 200),
    nt: s.nt ? 1 : 0, left: numOr(s.left, -1), tp: numOr(s.tp, 0)};
  o.b = listOf(s.b, 8).map(x => Array.isArray(x) ? [strOf(x[0], 60), strOf(x[1], 60), strOf(x[2], 80), strOf(x[3], 30), safePic(x[4])] : ["", "", "", "", ""]);
  if (s.u === "eur") o.u = "eur";
  if (s.h && typeof s.h === "object"){   // a property: photos and details while guessing, the source after
    o.h = {ex: s.h.ex ? 1 : 0, d: strOf(s.h.d, 1500), pics: listOf(s.h.pics, 20).map(safePic).filter(Boolean),
      facts: listOf(s.h.facts, 20).filter(Array.isArray).map(f => [strOf(f[0], 40), strOf(f[1], 80)]),
      ppm: numOr(s.h.ppm, 0), src: strOf(s.h.src, 120), url: /^https:\/\/[^\s"'<>]+$/.test(strOf(s.h.url, 400)) ? s.h.url : ""};
  }
  if (s.ph === "reveal"){
    o.nx = numOr(s.nx, -1);
    o.price = numOr(s.price, 0);
    o.bp = listOf(s.bp, 8).map(x => numOr(x, 0));
    o.res = listOf(s.res, 60).map(r => Array.isArray(r) ? [strOf(r[0], 20), strOf(r[1], 16), numOr(r[2], 0), numOr(r[3], 0), numOr(r[4], 0)] : ["", "", 0, 0, 0]);
    o.team = s.team && typeof s.team === "object" ? {avg: numOr(s.team.avg, 0), pts: numOr(s.team.pts, 0)} : null;
  }
  if (Array.isArray(s.sc)) o.sc = listOf(s.sc, 30).map(r => Array.isArray(r) ? [strOf(r[0], 20), strOf(r[1], 16), numOr(r[2], 0)] : ["", "", 0]);
  if (Array.isArray(s.pl)) o.pl = listOf(s.pl, 30).map(x => strOf(x, 16));
  if (Array.isArray(s.gc)) o.gc = [numOr(s.gc[0], 0), numOr(s.gc[1], 0)];
  return o;
}
