# Cât costă? 🛒

A party game in Romanian: guess the real prices (in RON) of products from Romanian supermarkets and fast-food chains.

Live: https://cristimanolescu.github.io/cat-costa/

## How it works

- **Host on a TV ("Gazdă (TV)"):** open the site on the TV and pick "Gazdă (TV)". A 4-letter code appears.
- **Phones-only game ("Joc doar pe telefoane"):** one person picks this option, types their name and gets a code. Everyone sees the products, the real price, their points, the round results and the standings on their own phone. The creator plays too and moves the game to the next product.
- **Players ("Sunt jucător"):** open the same site on a phone, pick "Sunt jucător", type a name and the code.
- The host picks the **category**: *Supermarket* (Lidl, Kaufland, Carrefour, Auchan; no store labels) or *Fast-food* (KFC, McDonald's, Taco Bell, Mesopotamia, Noodle Pack; the restaurant name is shown; one or more chains can be selected).
- For *Supermarket* the host also picks the **mode**: single product (guess one price) or basket (4-5 random products, guess the total). *Fast-food* is single products only.
- Everyone sends a price from their phone; the host reveals the real price and awards points.

## Tech

- Single self-contained `index.html` plus product photos in `img/` (newer products link to photos on the stores' and chains' own sites).
- Host ↔ phones connection: MQTT over secure WebSocket via free public brokers (shiftr.io on port 443, with HiveMQ and EMQX as fallbacks; no accounts), so it works on any network, including mobile data. On claude.ai the artifact uses the built-in "room" capability instead.
- Works on any static host (GitHub Pages, Netlify, etc.).
- Photo check page: open `index.html#verifica`.

## Data

160 supermarket products and 231 fast-food products, all with photos.

- Supermarket prices: lidl.ro (20 Dec 2026), carrefour.ro (Dec 2026), and the Wolt catalogs of Kaufland Sfântu Gheorghe and Auchan Brașov Coresi (Dec 2026).
- Fast-food prices: official sites only (kfc.ro, taco-bell.ro, mesopotamia.ro, noodlepack.ro, Dec 2026). Never delivery apps.
- **Exception: McDonald's.** mcdonalds.ro shows no prices, so its 70 prices come from an unofficial PriceListo list (pricelisto.com) that says it was updated in April 2025 and may come from a delivery-app listing ("virtual venue, Cluj-Napoca"). The game shows this as the source. The PDF is kept locally and ignored by git. Photos are linked from mcdonalds.ro.
- Chains and items left out for now: see [TODO.md](TODO.md).

Product photos come from the stores' and chains' websites and are used for a private game.

## Conventions

The app's UI text is in Romanian. Code, comments, commit messages and docs are in English.
