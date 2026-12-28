// The connection between this screen and the game's server. It comes back by itself after the phone
// was locked, the Wi-Fi dropped or the page was reloaded.
import type { ClientMessage, CreatedGame, CreateGame, ErrorCode, ServerMessage, State } from "./protocol";

const PING = 10_000, SILENT = 8_000, FIRST_WAIT = 500, MAX_WAIT = 5_000, MAX_UNSENT = 20;

/** What the server sent, with its countdowns turned into moments on this device's clock. */
export interface Live {
  state: State;
  endsAt: number | null;
  nextAt: number | null;
}
export const secondsLeft = (at: number | null): number => (at === null ? 0 : Math.max(0, Math.ceil((at - Date.now()) / 1000)));

interface Events {
  /** the first message: who this is */
  hello(): ClientMessage;
  welcome?(token: string): void;
  state(live: Live): void;
  /** the server refused; it won't be asked again */
  refused(code: ErrorCode): void;
}

/** Shown at the bottom of every screen, to help find problems at a party. */
export function status(text: string): void {
  for (const el of document.querySelectorAll(".netInfo")) el.textContent = text;
}

export class Connection {
  private ws: WebSocket | null = null;
  private joined = false;
  private over = false;
  private wait = FIRST_WAIT;
  private timer = 0;
  private lastHeard = 0;
  /** what was sent while offline goes out as soon as the connection is back; each message says which round
      or phase it is for, so one that comes too late changes nothing */
  private unsent: ClientMessage[] = [];
  private readonly url: string;

  constructor(code: string, private readonly events: Events) {
    this.url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/games/${code}/ws`;
    setInterval(() => this.check(), PING);
    window.addEventListener("online", () => this.hurry());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.hurry();
    });
    this.open();
  }

  send(message: ClientMessage): void {
    if (this.joined && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
    else if (!this.over && this.unsent.length < MAX_UNSENT) this.unsent.push(message);
  }

  /** on purpose: the others don't wait for this player */
  leave(): void {
    this.send({ type: "leave" });
    this.close();
  }

  /** no more connections; the player stays in the game for a while */
  close(): void {
    this.over = true;
    clearTimeout(this.timer);
    this.ws?.close();
  }

  private open(): void {
    clearTimeout(this.timer);
    if (this.over) return;
    const ws = new WebSocket(this.url);
    this.ws = ws;
    this.joined = false;
    this.lastHeard = Date.now();
    ws.onopen = () => ws.send(JSON.stringify(this.events.hello()));
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      this.lastHeard = Date.now();
      if (e.data !== "pong") this.receive(JSON.parse(String(e.data)) as ServerMessage);
    };
    ws.onclose = () => {
      if (ws === this.ws) this.retry();
    };
  }

  private receive(message: ServerMessage): void {
    if (message.type === "welcome") {
      this.joined = true;
      this.wait = FIRST_WAIT;
      status("Conectat la joc.");
      this.events.welcome?.(message.token);
      for (const waiting of this.unsent.splice(0)) this.send(waiting);
    } else if (message.type === "state") {
      const { state } = message, now = Date.now();
      this.events.state({
        state,
        endsAt: state.endsIn === null ? null : now + state.endsIn,
        nextAt: state.nextIn === null ? null : now + state.nextIn,
      });
    } else {
      this.close();
      status("");
      this.events.refused(message.code);
    }
  }

  private retry(): void {
    this.joined = false;
    this.ws = null;
    if (this.over) return;
    status("Se reconectează… Verificați internetul dacă durează.");
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.open(), this.wait);
    this.wait = Math.min(this.wait * 2, MAX_WAIT);
  }

  /** A connection can die without a sign; if the server doesn't answer, start a new one. */
  private check(): void {
    const ws = this.ws;
    if (this.over || !ws) return;
    if (ws.readyState === WebSocket.OPEN) ws.send("ping");
    const asked = Date.now();
    setTimeout(() => {
      if (ws !== this.ws || this.over || this.lastHeard >= asked) return;
      ws.onclose = null;
      ws.close();
      this.retry();
    }, SILENT);
  }

  private hurry(): void {
    if (this.over) return;
    if (this.ws) this.check();
    else this.open();
  }
}

/** Creates a game, trying again until the server answers. */
export async function createGame(game: CreateGame): Promise<CreatedGame> {
  for (;;) {
    let busy = false;
    try {
      const answer = await fetch("/api/games", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(game),
      });
      if (answer.ok) return (await answer.json()) as CreatedGame;
      busy = answer.status === 429;
    } catch { /* offline */ }
    status(busy ? "Prea multe jocuri create. Mai încercăm în câteva secunde…" : "Nu putem crea jocul. Verificați internetul; mai încercăm…");
    await new Promise((done) => setTimeout(done, busy ? 10_000 : 3000));
  }
}
