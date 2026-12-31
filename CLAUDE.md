# Cât costă?

See [README.md](README.md) for how the game works and [TODO.md](TODO.md) for what was left out.

## Every change goes through a pull request

- Never commit or push directly to `main`: every push to `main` is published on the live site.
- For each change, create a branch from an up-to-date `main`, commit there, push the branch and open a PR to `main`.
- Say in the PR what changed and how it was tested.
- Don't merge the PR unless the owner asks for it.

## Risky changes go on the test site first

https://test.catcostapretul.ro is a separate Worker (`cat-costa-test`) with its own games and statistics, so nothing there reaches real players. It now runs PR #13, and its settings (the `test` environment in `wrangler.jsonc`) work only with that version, so they will be added after #13 is merged. Until then, ask the owner before putting anything else there.

- Use it before merging a change to: the server, the messages or the connection, `wrangler.jsonc`, the database, the security headers, or the build and deployment. Also for large changes, or when unsure.
- Small changes (texts, styles, products, docs) don't need it.
- Changes to Durable Object classes always need it: once they are live, Cloudflare can't roll back to an earlier version.
- Test there with automated tests where they exist, then ask the owner to play a game on real phones. Say in the PR what was tested.
- It holds one version at a time. Before replacing it, check that nobody is testing another PR.
- Never test with a plain `wrangler deploy`: it publishes on the live site.

## Commit names

Start every commit message and PR title with its type (a squash merge can use the PR title as the commit name):

- `feat:` something new for the players, including new products
- `fix:` something that didn't work or look right
- `chore:` everything else: docs, code cleanup, deployment

Example: `fix: show the next-product countdown once on the host's phone`

## Working on the code

- The site is in `web/` (TypeScript, pnpm), the server in `api/` (Rust). How to run and check them: see the README.
- Prices must never be in `web/` or in a message sent before the reveal. What screens get is decided only in `api/game/src/view.rs`.
- After a change in `api/game/src/protocol.rs`, run `pnpm types` and commit `web/src/protocol.ts`.

## Product data (`api/data/`)

- Take prices only from the stores' and chains' official sites, never from delivery apps. The one exception is McDonald's (see the README).
- For a product on offer, use the regular (crossed-out) price.
- Keep the number of supermarket products equal for Lidl, Kaufland, Carrefour and Auchan.
- Check new photos at `#verifica`, and check that each one shows the right product.
