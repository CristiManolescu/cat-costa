# Cât costă? 🛒

A party game in Romanian: guess the real prices (in RON) of products from Romanian supermarkets and fast-food chains.

Live: https://catcostapretul.ro/

## How it works

- **Host on a TV ("Joc cu televizorul"):** open the site on the TV and pick "Joc cu televizorul". A 4-letter code appears.
- **Game without a TV ("Joc fără televizor"), on phones or computers:** one person picks this option, types their name and gets a code. Everyone sees the products, the real price, their points, the round results and the standings on their own screen. The creator plays too and moves the game to the next product.
- **Alone ("Joc de unul singur"):** one player answers 5 or 10 questions, with no code to share. It needs an internet connection, because the server keeps the prices. The price shows right after each answer, and the end screen lists every answer. Up to 150 points per question (closeness, plus 50 within 2%); the best score for each kind of game is kept in the browser.
- **Players ("Am un cod de joc"):** open the same site on a phone, pick "Am un cod de joc", type a name and the code.
- **Invite link:** in the lobby, the host can send a link ("Trimite linkul") or show a QR code. Both open the game with the code filled in (`#joc=ABCD`), so players only type their name. Works with and without a TV.
- The host picks the **category**: *Supermarket* (Lidl, Kaufland, Carrefour, Auchan; no store labels) or *Fast-food* (KFC, McDonald's, Taco Bell, Mesopotamia, Noodle Pack; the restaurant name is shown; one or more chains can be selected) or *Imobiliare* (properties, guessed in euros).
- For *Supermarket* the host also picks the **mode**: single product (guess one price) or basket (4-5 random products, guess the total). *Fast-food* and *Imobiliare* are single products only.
- For *Imobiliare* the host also picks the **type**: *De cumpărat* (guess the price) or *De închiriat* (guess the monthly rent). A property is only in one of them. *De închiriat* can be chosen once `api/data/homes-rent.json` has a listing.
- *Imobiliare* shows each property with a photo viewer (swipe, arrows, keyboard, full screen; on the TV also thumbnails and a slideshow), the key details and the description, on the TV and on every phone. The price per m² and the link to the listing appear only after the reveal.
- Products shown in earlier games are remembered on the host device (`cc-seen` in localStorage), so new games use products not shown yet first; once all were shown, the ones seen longest ago come back.
- Everyone sends a price from their phone; the server reveals the real price and awards points.
- The host can remove a player ("Scoate") and stop new ones from joining ("Nu mai primi jucători").
- A reload or a lost connection changes nothing: the game goes on where it was. A game nobody touches is deleted after 6 hours.

## Run it on your computer

You need [Docker](https://docs.docker.com/get-docker/). For the site outside Docker, also Node 24 and [pnpm](https://pnpm.io/installation).

**Everything in Docker:** `docker compose up --watch`, then open http://localhost:5173. The first start takes a few minutes, because it builds the server.

**For daily work**, only the server in Docker; the site reloads faster and Rust isn't needed:

```sh
pnpm install
pnpm dev     # both, in one terminal: http://localhost:5173
```

Ctrl+C stops both. To run them in separate terminals: `pnpm dev:api` and `pnpm dev:web`.

Both rebuild when you change a file. No Cloudflare account is needed: games and statistics stay on your computer (`docker compose down -v` deletes them).

**Real properties:** `pnpm homes` collects 50 homes for sale and 50 to rent for *Imobiliare*, from storia.ro and olx.ro. They are for games on your own computer; read [the crawler's README](crawler/README.md) before committing them.

**With real phones:** open the game on the computer at `http://<the computer's IP address>:5173`, not at `localhost`. Then the QR code works for phones on the same Wi-Fi.

| Command | What it checks |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm test` | the site |
| `pnpm test:api` | the rules, the scoring and the product data (needs Rust) |
| `pnpm test:e2e` | whole games in browsers, with the game running; once before: `pnpm --filter web exec playwright install chromium` |
| `pnpm test:crawler` | the property crawler (needs Rust) |
| `pnpm types` | writes `web/src/protocol.ts` again after a change in `api/game/src/protocol.rs` (needs Rust) |

## Tech

- `web/`: the site, in TypeScript, built with Vite, without a framework.
  - `src/main.ts`: startup and navigation. `src/tv.ts`, `src/phones.ts`, `src/solo.ts`, `src/join.ts`: the TV, the game without a TV, the solo game, joining a game.
  - `src/player.ts`: a phone's screen during a game. `src/home.ts`: property card and photo viewer. `src/setup.ts`: the choices before a game.
  - `src/connection.ts`: the WebSocket to the server; it reconnects by itself. `src/protocol.ts`: the messages, generated from Rust.
  - `src/theme.ts`: light/dark mode. The first visit uses the system setting; once the user presses the button in the top corner, their choice is saved on the device (`cc-theme`).
  - `public/img/`: product photos (newer products link to photos on the stores' and chains' own sites). `public/_headers`: security headers.
- `api/`: the server, in Rust, on Cloudflare Workers.
  - `game/`: the rules and scoring, without anything about Cloudflare. `src/protocol.rs` has every message, `src/view.rs` decides what each screen may see.
  - `worker/`: connections, clock and storage. Each game is a [Durable Object](https://developers.cloudflare.com/durable-objects/), found by its 4-letter code.
  - `data/`: the products and prices; see [its README](api/data/README.md).
- `crawler/`: collects property listings for `api/data/`, in Rust; see [its README](crawler/README.md).
- How a round works: the server sends the product without its price, collects the guesses until the time is up or everyone answered, gives the points, and only then sends the price. The host's device only shows the game and sends the button presses.
- Fair play:
  - No device has a price before the reveal, not even the host's. Prices aren't in the site's files either.
  - A secret token, made by the server for each player and host, proves who sends a message. Only the host's works for starting, revealing, removing and locking.
  - Limits: 50 players in a game, and for each address 10 new games and 150 connections in a minute. Only the game's own pages can connect.
  - Known limits: old prices are in this repository's history. Players can still search for a product on a store's site; the round timer limits that. Someone who guesses a running game's code can join it; the host can remove them and lock the game.
- Statistics: visits (Cloudflare Web Analytics, only on the live site) and the games counter (`api/worker/src/stats.rs`). No cookies; names and game codes are not kept. Visible only in the owner's Cloudflare account: visits under Web Analytics, games in the D1 database `cat-costa-stats` (table `games` by day, view `monthly` for totals).
- Photo check page: open `#verifica`.

## Publishing

GitHub Actions checks every pull request (`.github/workflows/checks.yml`) and publishes every push to `main` on Cloudflare (`deploy.yml`), using `wrangler.jsonc`. It needs a Cloudflare API token, saved in the repository as the secret `CLOUDFLARE_API_TOKEN`. The automatic builds in the Cloudflare dashboard must be off, because they can't build Rust.

**Test site:** `pnpm release:test` publishes the current branch at https://test.catcostapretul.ro, a separate Worker (`cat-costa-test`, the `test` environment in `wrangler.jsonc`) with its own games and statistics database. It is run by hand and needs `wrangler login` with access to the owner's Cloudflare account, Rust with the `wasm32-unknown-unknown` target, and `worker-build` (versions in `deploy.yml`). When to use it: see [CLAUDE.md](CLAUDE.md).

## Data

320 supermarket products (80 each from Lidl, Kaufland, Carrefour and Auchan) and 231 fast-food products, all with photos.

- Supermarket prices: official sites only (lidl.ro, kaufland.ro, carrefour.ro, auchan.ro, Dec 2026). For products on offer when collected on 25 Dec 2026, the game uses the regular (crossed-out) price. Keep the number of products per store equal.
- Fast-food prices: official sites only (kfc.ro, taco-bell.ro, mesopotamia.ro, noodlepack.ro, Dec 2026). Never delivery apps.
- **Exception: McDonald's.** mcdonalds.ro shows no prices, so its 70 prices come from a PriceListo PDF file (pricelisto.com). The game shows pricelisto.com as the source. The PDF is in the repository (`api/data/mcdonalds-ro-menu-prices.pdf`) as the source for these prices. Photos are linked from mcdonalds.ro.
- **Properties:** 300 homes for sale and 300 to rent, collected from storia.ro and olx.ro with `pnpm homes` (Dec 2026), 30 of each in 10 cities. Prices are the asking prices. Photos load from the two sites and stop working when an ad expires; check them at `#verifica`. Publishing them needs permission: see [TODO.md](TODO.md). The made-up homes in `api/data/homes-example.json` are used only when `homes.json` is empty.
- Chains and items left out for now: see [TODO.md](TODO.md).

Product photos come from the stores' and chains' websites and are used for a private game.

## Conventions

The app's UI text is in Romanian. Code, comments, commit messages and docs are in English.

Every change is made on a branch and goes through a pull request to `main`; nothing is pushed directly to `main`, because that publishes the live site.
