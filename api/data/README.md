# Product data

The prices live here and are built into the server. They never reach a screen before the reveal.
`pnpm test:api` checks these files: unique ids, known sources, existing photos, and equal numbers for the four supermarkets.

Photos: leave out `photo` to use `web/public/img/<id>.jpg`, or give an `https://` address.
Check new ones at `http://localhost:5173/#verifica`, and check that each shows the right product.

## `supermarket.json` and `fast-food.json`

One product per line. Players can see the `id`, so it must not give away the price.

| Field | Meaning |
|---|---|
| `id` | unique; also the name of a local photo |
| `name`, `size` | shown while guessing |
| `store` | the supermarket (only for counting, not shown) or the restaurant (shown) |
| `price` | in lei; for a product on offer, the regular (crossed-out) price |
| `source` | a key from `sources.json`; shown after the reveal |
| `photo` | optional `https://` address |

`mcdonalds-ro-menu-prices.pdf` is the source for the McDonald's prices (see the main README).

## `homes.json` and `homes-rent.json`

The real property listings: `homes.json` for sale, `homes-rent.json` to rent. A property is only in one of them.
While `homes-rent.json` is empty, "De închiriat" can't be chosen in the game.

For the homes for sale there are examples. While `homes.json` is empty, the game uses `homes-example.json`: made-up homes with made-up
prices, always marked "Exemplu" on screen. As soon as `homes.json` has one listing, the examples are gone.

`pnpm homes` fills both files with listings from storia.ro and olx.ro; see [the crawler](../../crawler/README.md). Its listings break the rules below, so they are for playing on your own computer: don't commit them without permission.

Before adding a listing to the live site:

- storia.ro forbids republishing its listings without written consent ([storia.ro/reguli](https://www.storia.ro/reguli/), 5.9 and 5.10).
- Photos belong to whoever posted them: use your own, or ones you have permission for.
- Write the description in your own words. No price (it spoils the game), no agent name, phone number or exact address.

Only `id`, `title`, `city`, `price` and `photos` are required; leave out what the listing doesn't say.

```json
{
  "id": "cluj-marasti-3cam",
  "title": "Apartament cu 3 camere",
  "city": "Cluj-Napoca", "area": "Mărăști",
  "price": 149000,
  "usableArea": 62, "builtArea": 71, "landArea": 300,
  "rooms": 3, "baths": 1,
  "floor": "3 din 8", "levels": "P+1", "year": 1985,
  "layout": "decomandat", "furnishing": "mobilat", "heating": "centrală proprie",
  "balcony": "1 balcon", "parking": "loc propriu", "energy": "B",
  "description": "Descrierea proprietății…",
  "photos": ["https://…/1.jpg", "img/homes/2.jpg"],
  "source": "imobiliare.ro, 24 decembrie 2026",
  "url": "https://…"
}
```

`price` is in euros (in `homes-rent.json`: the rent for a month) and the areas in m². `floor` is for an apartment, `levels` for a house. `yearRange` ("1977 – 1990") is for a listing without an exact `year`. At most 20 photos, the best one first.
`source` and `url` are shown only after the reveal.
