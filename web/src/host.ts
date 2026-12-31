// What every device that runs a game does, with or without a TV: creates it or continues the saved one,
// and remembers the products it has shown.
import { Connection, createGame, type Live, status } from "./connection";
import { store } from "./dom";
import type { ClientMessage, Screen, Settings, State } from "./protocol";

type Saved = { code: string; token: string };
const savedKey = (screen: Screen): string => `cc-game-${screen}`;

/** The running game on this device, if there is one to go back to. */
export function savedGame(screen: Screen): Saved | null {
  const s = store.get<Saved>(savedKey(screen));
  return s && typeof s.code === "string" && typeof s.token === "string" ? { code: s.code, token: s.token } : null;
}

export class Host {
  live: Live | null = null;
  private connection: Connection | null = null;

  constructor(
    private readonly screen: Screen,
    private readonly name: string | null,
    private readonly settings: Settings | null,
    private readonly render: (live: Live) => void,
  ) {}

  /** resume = go on with the saved game; if it's over, a new one is created */
  async start(resume: boolean): Promise<void> {
    let game = resume ? savedGame(this.screen) : null;
    if (!game) {
      game = await createGame({ screen: this.screen, name: this.name, settings: this.settings });
      store.set(savedKey(this.screen), game);
    }
    const { code, token } = game;
    void keepAwake();
    this.connection = new Connection(code, {
      hello: () => ({ type: "host", token }),
      state: (live) => {
        this.live = live;
        remember(live.state);
        this.render(live);
      },
      refused: (code) => {
        if (code === "notFound") void this.start(false);
        else status("Jocul s-a oprit. Reîncărcați pagina.");
      },
    });
  }

  send(message: ClientMessage): void {
    this.connection?.send(message);
  }
  leave(): void {
    this.connection?.leave();
  }
  /** also a new game after the standings */
  startGame(): void {
    this.send({ type: "start", seen: seen() });
  }
  reveal(): void {
    const s = this.live?.state;
    if (s) this.send({ type: "reveal", game: s.game, round: s.round });
  }
  next(): void {
    const s = this.live?.state;
    if (s) this.send({ type: "next", game: s.game, round: s.round });
  }
}

// Products shown in earlier games on this device: id -> when. New games use products not shown yet first.
type Seen = Record<string, number>;
const MAX_SEEN = 1000;
const seenEntries = (): [string, number][] =>
  Object.entries(store.get<Seen>("cc-seen") ?? {})
    .filter((e): e is [string, number] => typeof e[1] === "number")
    .sort((a, b) => a[1] - b[1]);
const seen = (): string[] => seenEntries().map(([id]) => id);

let remembered = "";
function remember(s: State): void {
  const key = `${s.code}:${s.game}:${s.round}`;
  if (s.phase !== "guess" || key === remembered) return;
  remembered = key;
  const now = Object.fromEntries(seenEntries()), t = Date.now();
  for (const item of s.items) now[item.id] = t;
  store.set("cc-seen", Object.fromEntries(Object.entries(now).sort((a, b) => a[1] - b[1]).slice(-MAX_SEEN)));
}

// Keep the screen on while hosting.
let hosting = false, wake: WakeLockSentinel | null = null;
async function keepAwake(): Promise<void> {
  hosting = true;
  if (wake || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
  try {
    wake = await navigator.wakeLock.request("screen");
    wake.addEventListener("release", () => { wake = null; });
  } catch { /* low battery, or not allowed */ }
}
document.addEventListener("visibilitychange", () => { if (hosting) void keepAwake(); });
