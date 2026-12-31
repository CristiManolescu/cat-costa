# Cât costă? 🛒

A party game in Romanian: guess the real prices (in RON) of products from Romanian supermarkets and fast-food chains.

Live: https://catcostapretul.ro/

## How it works

- **Host on a TV ("Joc cu televizorul"):** open the site on the TV and pick "Joc cu televizorul". A 4-letter code appears.
- **Game without a TV ("Joc fără televizor"), on phones or computers:** one person picks this option, types their name and gets a code. Everyone sees the products, the real price, their points, the round results and the standings on their own screen. The creator plays too and moves the game to the next product.
- **Alone ("Joc de unul singur"):** one player answers 5 or 10 questions, with no code and no connection to the game servers. The price shows right after each answer, and the end screen lists every answer. Up to 150 points per question (closeness, plus 50 within 2%); the best score for each kind of game is kept in the browser.
- **Players ("Am un cod de joc"):** open the same site on a phone, pick "Am un cod de joc", type a name and the code.
- **Invite link:** in the lobby, the host can send a link ("Trimite linkul") or show a QR code. Both open the game with the code filled in (`#joc=ABCD-…`; the part after the code is a fingerprint of the host's key), so players only type their name. Works with and without a TV.
- The host picks the **category**: *Supermarket* (Lidl, Kaufland, Carrefour, Auchan; no store labels) or *Fast-food* (KFC, McDonald's, Taco Bell, Mesopotamia, Noodle Pack; the restaurant name is shown; one or more chains can be selected) or *Imobiliare* (properties, guessed in euros).
- For *Supermarket* the host also picks the **mode**: single product (guess one price) or basket (4-5 random products, guess the total). *Fast-food* and *Imobiliare* are single products only.
- For *Imobiliare* the host also picks the **type**: *De cumpărat* (guess the price) or *De închiriat* (guess the monthly rent). A property is only in one of them. *De închiriat* can be chosen once `HOMES_RENT` in `data/homes.js` has a listing.
- *Imobiliare* shows each property with a photo viewer (swipe, arrows, keyboard, full screen; on the TV also thumbnails and a slideshow), the key details and the description, on the TV and on every phone. The price per m² and the link to the listing appear only after the reveal.
- Products shown in earlier games are remembered on the host device (`cc-seen` in localStorage), so new games use products not shown yet first; once all were shown, the ones seen longest ago come back.
- Everyone sends a price from their phone; the host reveals the real price and awards points.

## Tech

- No build step. Files:
  - `index.html`: the page markup.
  - `css/style.css`: all styles.
  - `data/products.js`: the product catalog with prices. Edit prices here.
  - `data/homes.js`: the property catalog. The top of the file explains the fields and the rules for adding a listing.
  - `js/theme.js`: light/dark mode. The first visit uses the system setting; once the user presses the light/dark button in the top corner, their choice is saved on the device (`cc-theme`) and used from then on.
  - `js/util.js`, `js/net.js`, `js/secure.js`, `js/home.js`, `js/host.js`, `js/player.js`, `js/solo.js`, `js/main.js`: helpers, connection, fair-play protection, property card and photo viewer, the host (TV or no-TV game), the player phone, the solo game, startup.
  - `js/stats.js`: statistics, only on the live site: visits (Cloudflare Web Analytics) and the games counter. No cookies; names and game codes are not sent. Visible only in the owner's Cloudflare account: visits under Web Analytics, games in the D1 database `cat-costa-stats` (table `games` by day, view `monthly` for totals).
  - `worker/`: the server code behind the games counter (`/api/game`) and its database tables. It keeps only daily totals.
  - `js/mqtt.min.js`: MQTT library (MQTT.js 5.10.1, MIT), unchanged from npm.
  - `js/qrcode.js`: QR code library (qrcode-generator 2.0.4 by Kazuhiko Arase, MIT), loaded only by the host.
  - `img/`: product photos (newer products link to photos on the stores' and chains' own sites).
- Host ↔ phones connection: MQTT over secure WebSocket via free public brokers (shiftr.io on port 443, with HiveMQ and EMQX as fallbacks; no accounts), so it works on any network, including mobile data. On claude.ai the artifact uses the built-in "room" capability instead.
- Works on any static host. The live site is on Cloudflare, which publishes every push to `main` using `wrangler.jsonc`; `.assetsignore` lists the files it leaves out. `_headers` sets the security headers; among others, other sites can't show the game inside their pages.
- Fair play (`js/secure.js`):
  - Players' phones never load the catalog. They get only the current product's name, size and photo; the price arrives at the reveal.
  - Guesses are encrypted for the host (ECDH P-256 + AES-GCM), so others on the public brokers can't read them.
  - A secret token per player, new for every game, stops anyone sending guesses or a name in someone else's place, or removing them from the game; replayed older messages are ignored.
  - The host signs every message (ECDSA P-256). Phones that joined by link or QR code accept only the host named in the link; with a typed code, they trust the first host they see for that code.
  - The host accepts at most 50 phones and only prices a phone could really send, ignores malformed messages, and numbers duplicate names.
  - The host's stored message (it has the players' names) is removed from the brokers when the game closes.
  - Everything from the network is type-checked before it's shown, and a Content Security Policy that allows no scripts from public CDNs limit what scripts can run.
  - Known limits: the catalog is a public file (`data/products.js`, also in this repository), so a player who knows where to look can find any price. The device that hosts the game has every price too, and in a no-TV game that device belongs to a player. Fixing this needs prices and scoring on a server.
  - Known limit: anyone can listen on the public brokers, so a stranger can find a running game's code and join it.
- Photo check page: open `index.html#verifica`.

## Data

320 supermarket products (80 each from Lidl, Kaufland, Carrefour and Auchan) and 231 fast-food products, all with photos.

- Supermarket prices: official sites only (lidl.ro, kaufland.ro, carrefour.ro, auchan.ro, Dec 2026). For products on offer when collected on 25 Dec 2026, the game uses the regular (crossed-out) price. Keep the number of products per store equal.
- Fast-food prices: official sites only (kfc.ro, taco-bell.ro, mesopotamia.ro, noodlepack.ro, Dec 2026). Never delivery apps.
- **Exception: McDonald's.** mcdonalds.ro shows no prices, so its 70 prices come from a PriceListo PDF file (pricelisto.com). The game shows pricelisto.com as the source. The PDF is in the repository (`mcdonalds-ro-menu-prices.pdf`) as the source for these prices. Photos are linked from mcdonalds.ro.
- **Properties: only examples for now.** The 3 homes in `data/homes.js` are made up, with made-up prices, and are marked "Exemplu" on screen. They disappear once a real listing is added. Their photos are CC0 ([credits](img/homes/CREDITS.md)). Why there are no listings from storia.ro and imobiliare.ro yet: see [TODO.md](TODO.md).
- Chains and items left out for now: see [TODO.md](TODO.md).

Product photos come from the stores' and chains' websites and are used for a private game.

## Conventions

The app's UI text is in Romanian. Code, comments, commit messages and docs are in English.

Every change is made on a branch and goes through a pull request to `main`; nothing is pushed directly to `main`, because that publishes the live site.
