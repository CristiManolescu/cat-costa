# Property crawler

Fills the game's *Imobiliare* category with listings from storia.ro and olx.ro.

```sh
pnpm homes                  # 50 for sale and 50 to rent; about 3 minutes, needs only Docker
pnpm homes --mode rent --cities cluj-napoca,sibiu --max-price 900
pnpm homes --add --limit 250 # 250 more of each, next to the ones already there
pnpm homes --help           # all the options
```

| File | What it gets |
|---|---|
| `api/data/homes.json`, `api/data/homes-rent.json` | full listings, which the game uses |
| `crawler/output/imobiliare-links-*.json` | links to imobiliare.ro listings, **without prices**, to look for listings by hand; not in git |

A run replaces the storia.ro and olx.ro listings in these files and keeps all the others, so listings added by hand stay. With `--add` it replaces nothing, and skips the homes that are already there.
With `pnpm dev` running, the server picks up the new listings by itself. To go back to the committed ones: `git restore api/data/homes.json api/data/homes-rent.json`.

## Before you commit the listings

**Merging them publishes them on the live site.** Don't do it without permission: storia.ro forbids republishing its listings without written consent, and the photos and texts belong to whoever posted them (see [the rules](../api/data/README.md) and [TODO.md](../TODO.md)). For a game on your own computer, leave them uncommitted.

## About the data

- A field that a listing doesn't state is left out. Nothing is guessed.
- `price` is the asking price in euros; prices in lei are converted at the day's BNR rate. For some new buildings it excludes VAT; the description then says "+ TVA".
- Prices, phone numbers, links and house numbers are masked in the description. Names of agents and agencies are not.
- Photos are links to the sites' own servers, and stop working when a listing expires. `--download-photos` saves them in `web/public/img/homes` instead: over 60 MB for 50 listings.

## The sites

The crawler says that it is one, waits a second between two requests to a site, reads only pages that the site's `robots.txt` allows, and stops using a site that refuses it. imobiliare.ro refuses crawlers on its search and listing pages, so only its public sitemaps are read; they give the type, neighbourhood, rooms and link, but no price.

## Code

`src/main.rs` has the options and spreads the results over cities and types. One file for each site; `cities.rs` has the cities, `text.rs` reads and masks the listing text, `store.rs` reads and writes the game's files.
Tests: `pnpm test:crawler` (needs Rust).
The field names in `src/model.rs` must match `HomeRow` in `api/game/src/catalog.rs`; `pnpm test:api` checks the files after a run.
