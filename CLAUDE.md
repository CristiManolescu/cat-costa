# Cât costă prețul?

See [README.md](README.md) for how the game works and [TODO.md](TODO.md) for what was left out.

## Every change goes through a pull request

- Never commit or push directly to `main`: Cloudflare publishes every push to `main` on the live site.
- For each change, create a branch from an up-to-date `main`, commit there, push the branch and open a PR to `main`.
- Say in the PR what changed and how it was tested.
- Don't merge the PR unless the owner asks for it.

## Commit names

Start every commit message and PR title with its type (a squash merge can use the PR title as the commit name):

- `feat:` something new for the players, including new products
- `fix:` something that didn't work or look right
- `chore:` everything else: docs, code cleanup, deployment

Example: `fix: show the next-product countdown once on the host's phone`

## Product data (`data/products.js`)

- Take prices only from the stores' and chains' official sites, never from delivery apps. The one exception is McDonald's (see the README).
- For a product on offer, use the regular (crossed-out) price.
- Keep the number of supermarket products equal for Lidl, Kaufland, Carrefour and Auchan.
- Check new photos at `index.html#verifica`, and check that each one shows the right product.
