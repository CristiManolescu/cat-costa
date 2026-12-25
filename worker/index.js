// Server code on Cloudflare. The game itself is served as plain files; only /api/game runs this.
// It keeps daily totals of games in the D1 database cat-costa-stats (tables in schema.sql):
// no names, game codes, IP addresses or anything else about a person or a single game.
const reply = status => new Response(null, {status, headers: {"cache-control": "no-store"}});
const CATS = ["super", "fast", "imob"], MODES = ["single", "basket"];

export default {
  async fetch(request, env){
    const url = new URL(request.url);
    if (url.pathname !== "/api/game") return reply(404);
    if (request.method !== "POST") return reply(405);
    // only the game's own pages; this stops accidents, not someone determined to fake games
    if (request.headers.get("origin") !== url.origin) return reply(403);
    // the address is only used to limit repeated requests, never stored
    const {success} = await env.LIMIT.limit({key: request.headers.get("cf-connecting-ip") || "local"});
    if (!success) return reply(429);

    let b;
    try { const t = await request.text(); b = t.length <= 200 ? JSON.parse(t) : null; } catch(e){}
    if (!b || !["start", "end"].includes(b.event) || !["tv", "phones"].includes(b.screen) || !CATS.includes(b.category) || !MODES.includes(b.mode)) return reply(400);
    const start = b.event === "start";
    if (start && !(Number.isInteger(b.players) && b.players >= 1 && b.players <= 50)) return reply(400);

    const day = new Date().toLocaleDateString("sv-SE", {timeZone: "Europe/Bucharest"});   // YYYY-MM-DD
    const add = [start ? 1 : 0, start ? 0 : 1, start ? b.players : 0];
    try {
      await env.DB.prepare(`INSERT INTO games (day, screen, category, mode, started, finished, players) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
        ON CONFLICT (day, screen, category, mode) DO UPDATE SET started = started + ?5, finished = finished + ?6, players = players + ?7`)
        .bind(day, b.screen, b.category, b.mode, ...add).run();
    } catch(e){ console.error("games counter:", e.message); return reply(503); }
    return reply(204);
  }
};
