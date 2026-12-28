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

## Real property listings

The *Imobiliare* category is ready, but has only example homes. Neither site gives its listing data to an automated tool (checked on 24 December 2026):

| Site | What was found | Way forward |
|---|---|---|
| storia.ro | Its terms forbid republishing or aggregating listing data without prior written consent ([5.9 and 5.10](https://www.storia.ro/reguli/)). The site blocks automated requests. | Ask OLX Online Services Romania for written consent |
| imobiliare.ro | Listing pages block automated requests. The public RSS feed has only titles and links. The terms have no general ban on reuse, but photos are watermarked to trace unauthorised copies. | Ask the site for permission or a data feed, or ask the agencies or owners for their own listings |

Listings can be added by hand in `data/homes.js`, with photos you have permission to use and a description in your own words. Listings expire: check that the photos still load at `index.html#verifica`.

## Fair play: run games on a server (not started)

What a player can still do, found in the security check of 26 Dec 2026:

- **Look up prices:** the whole catalog is public, at `/data/products.js` on the live site and in this repository.
- **Cheat as the host:** the host's device has every price. In a phones-only game the host also plays.
- **Join uninvited:** the game uses public message servers, where strangers can find a running game's code and join it. There is no way to remove a player yet.
- **Pose as the host to players who type the code:** they trust the first host that answers. The invite link and QR code are protected.

Idea: run each game on our own Cloudflare server (a Durable Object per game). It would keep the prices, collect the guesses, do the scoring and send the price only at the reveal. It would also replace the public message servers.

- The prices must leave the public files, and the repository must become private (the prices are also in its history).
- Before making it private, check the GitHub plan: on the free one, the rule that protects `main` probably stops working.
- The claude.ai version has no such server, so decide whether to keep it.
- Players could still search for a product on a store's site; the round timer limits that.

## Smaller notes

- **McDonald's** is in the game with prices taken from a PriceListo PDF file ([`mcdonalds-ro-menu-prices.pdf`](mcdonalds-ro-menu-prices.pdf), in the repository as the source for these prices). Replace them with official prices (for example from the McDonald's app) when possible. Left out because no matching official photo was found or the product differs: Nacho Triplu burgers and menus, Fresh Deluxe burger alone, the 5-piece wings menu (the photo shows 9), Cheesy Sticks, Home menus, Happy Meals, decaf coffees, most sauces and duplicate drink sizes.

- **Mesopotamia** (42 products) and **Noodle Pack** (24 products) have fewer than 50 items because their menus are smaller.
- **KFC** has 45 products. Some category pages on kfc.ro list products under the wrong category, so each price was taken from the product's own page.
- **Kaufland** prices come from the offers page on kaufland.ro, the only place it shows prices, so the choice is limited to what is on that page in a given week.
- **Carrefour** prices are from carrefour.ro; a few products were on promotion when collected.
- Photos for the new products are linked from the stores' and chains' own sites. Check that they all load at `index.html#verifica`.
