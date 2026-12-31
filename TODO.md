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

The *Imobiliare* category is ready, but has only example homes on the live site. `pnpm homes` collects real listings ([crawler](crawler/README.md)), but publishing them needs permission (checked on 29 December 2026):

| Site | What was found | Way forward |
|---|---|---|
| storia.ro | Its terms forbid republishing or aggregating listing data without prior written consent ([5.9 and 5.10](https://www.storia.ro/reguli/)). The crawler can read it, and its `robots.txt` allows that. | Ask OLX Online Services Romania for written consent |
| olx.ro | The crawler can read it. Its terms on reuse were not checked; the photos and texts belong to whoever posted them. | Ask the same company |
| imobiliare.ro | Listing pages block automated requests. The public RSS feed has only titles and links. The terms have no general ban on reuse, but photos are watermarked to trace unauthorised copies. The crawler collects only links. | Ask the site for permission or a data feed, or ask the agencies or owners for their own listings |

Listings can be added by hand in `api/data/homes.json`, with photos you have permission to use and a description in your own words. Listings expire: check that the photos still load at `#verifica`.

## Fair play: hide the old prices

Games now run on our own server, which keeps the prices until the reveal. Left to do, by the owner:

- Make the repository private: the prices are in it, and in its history. Copies made before that keep them.
- Before that, check the GitHub plan: on the free one, a private repository loses the rule that protects `main`.
- Turn off GitHub Pages: it still publishes the whole repository, prices included.

## Smaller notes

- **McDonald's** is in the game with prices taken from a PriceListo PDF file ([`mcdonalds-ro-menu-prices.pdf`](api/data/mcdonalds-ro-menu-prices.pdf), in the repository as the source for these prices). Replace them with official prices (for example from the McDonald's app) when possible. Left out because no matching official photo was found or the product differs: Nacho Triplu burgers and menus, Fresh Deluxe burger alone, the 5-piece wings menu (the photo shows 9), Cheesy Sticks, Home menus, Happy Meals, decaf coffees, most sauces and duplicate drink sizes.

- **Mesopotamia** (42 products) and **Noodle Pack** (24 products) have fewer than 50 items because their menus are smaller.
- **KFC** has 45 products. Some category pages on kfc.ro list products under the wrong category, so each price was taken from the product's own page.
- **Kaufland** prices come from the offers page on kaufland.ro, the only place it shows prices, so the choice is limited to what is on that page in a given week.
- **Carrefour** prices are from carrefour.ro; a few products were on promotion when collected.
- Photos for the new products are linked from the stores' and chains' own sites. Check that they all load at `#verifica`.
