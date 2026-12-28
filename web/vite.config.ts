import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { type Plugin, transformWithOxc } from "vite";
import { defineConfig } from "vitest/config";

// older TV browsers: Chromium 80 and newer
const TARGET = "es2020";
// the server: from `pnpm dev:api`, or the other container in Docker
const API = process.env.API_URL ?? "http://localhost:8787";

/**
 * Serves src/theme.ts as /theme.js, a plain script. It must run before the page is drawn, or the page
 * would flash in the wrong colours, and the scripts Vite makes by itself run only after that.
 */
function themeScript(): Plugin {
  const file = fileURLToPath(new URL("./src/theme.ts", import.meta.url));
  const compile = async () =>
    (await transformWithOxc(await readFile(file, "utf8"), file, { target: TARGET })).code;
  return {
    name: "theme-script",
    transformIndexHtml: () => [{ tag: "script", attrs: { src: "/theme.js" }, injectTo: "head" }],
    configureServer(server) {
      server.middlewares.use("/theme.js", (_req, res, next) => {
        compile().then((code) => {
          res.setHeader("content-type", "text/javascript");
          res.end(code);
        }, next);
      });
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "theme.js", source: await compile() });
    },
  };
}

export default defineConfig({
  plugins: [themeScript()],
  build: { target: TARGET },
  server: {
    host: true, // phones on the same Wi-Fi can join
    port: 5173,
    strictPort: true,
    proxy: { "/api": { target: API, ws: true } },
  },
  test: { include: ["tests/**/*.test.ts"] },
});
