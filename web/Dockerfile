# The site for local development (Vite). The live site doesn't use Docker.
FROM node:24-slim
RUN npm install -g pnpm@12.4.2
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --filter web
COPY web web
EXPOSE 5173
CMD ["pnpm", "dev:web"]
