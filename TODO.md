# Left out for now (December 2026)

## Fast-food chains without official prices

The fast-food mode only uses prices from each chain's **official site** (never Glovo, Wolt, Bolt or other delivery apps). These chains were left out because no official page with prices was found:

| Chain | Official site | Problem | Idea |
|---|---|---|---|
| Burger King | (Romanian site not confirmed) | burgerking.ro shows no prices (it looks like a German/generic page) | Check the official "Burger King România" app |
| Wendy's | (no Romanian site found) | wendys.ro didn't load; wendys.com has no Romanian menu | Check the official Wendy's app / restaurant menu boards |
| Popeyes | (unknown) | popeyes.ro is **not** the official site (unrelated project) | Find the official Popeyes Romania site or app |
| Dristor Kebab | dristorkebap.ro | No menu or prices on the site, only a link to the app | Check the official Dristor Kebap app |
| Chopstix | chopstix.ro | /meniu lists only categories, no prices | Look for a price list (PDF) or the official app |

Target: about 50 of the most popular products per chain, single items and menus (e.g. burger + fries + drink).

## Imobiliare (real estate): no data yet

The category is in the game but greyed out until `IMOB` in `data/products.js` has entries. What was found when checking imobiliare.ro (21 Dec 2026):

- **Listing pages** (`/vanzare-apartamente/...`, `/oferta/...`) are behind DataDome bot protection: automated requests get a 403 captcha page. No public API (`/api/` is disallowed in robots.txt).
- **RSS feed** (`/rss-listings.xml`) works and lists the latest ~1,500 listings, but only link, title and date: **no price, size or photo**.
- **Price index pages** (`/indicele-imobiliare-ro/<city>`) load fine and show average asking prices in €/m² per city and neighbourhood.
- Open questions before adding data: prices are in **euro**, while the game shows and parses lei (`parseLei` also rejects values over 100,000), so the category needs either euro support or a conversion. Listing photos belong to the people who posted them.

## Smaller notes

- **McDonald's** is in the game with prices taken from a PriceListo PDF file ([`mcdonalds-ro-menu-prices.pdf`](mcdonalds-ro-menu-prices.pdf), in the repository as the source for these prices). Replace them with official prices (for example from the McDonald's app) when possible. Left out because no matching official photo was found or the product differs: Nacho Triplu burgers and menus, Fresh Deluxe burger alone, the 5-piece wings menu (the photo shows 9), Cheesy Sticks, Home menus, Happy Meals, decaf coffees, most sauces and duplicate drink sizes.

- **Mesopotamia** (42 products) and **Noodle Pack** (24 products) have fewer than 50 items because their menus are smaller.
- **KFC** has 45 products. Some category pages on kfc.ro list products under the wrong category, so each price was taken from the product's own page.
- **Auchan** prices come from Auchan Brașov Coresi's catalog on Wolt (auchan.ro blocks automated reading of its product lists). They may be slightly higher than in store. Like Kaufland, this is a supermarket, not fast food.
- **Carrefour** prices are from carrefour.ro; a few products were on promotion when collected.
- Photos for the new products are linked from the stores' and chains' own sites. Check that they all load at `index.html#verifica`.
