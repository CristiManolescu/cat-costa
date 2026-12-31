# The server for local development: the same runtime Cloudflare uses, on this computer, without an account.
# The live site doesn't use Docker.
FROM node:24-slim AS node

FROM rust:1.99-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl pkg-config libssl-dev && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && npm install -g pnpm@12.4.2
RUN rustup target add wasm32-unknown-unknown && cargo install worker-build@0.10.0 --locked
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --filter cat-costa

COPY wrangler.jsonc ./
COPY api api
# the first build, so the container starts quickly
RUN cd api/worker && worker-build --release

ENV CI=1 WRANGLER_SEND_METRICS=false
EXPOSE 8787
# the site comes from Vite here, so its folder is empty
CMD mkdir -p web/dist \
  && pnpm wrangler d1 execute DB --local --file api/schema.sql \
  && exec pnpm wrangler dev --ip 0.0.0.0 --port 8787
