// Changes the built site (web/dist) for test.catcostapretul.ro; `pnpm release:test` runs it after the build.
import { readFileSync, writeFileSync } from "node:fs";

function change(file, from, to) {
  const url = new URL(`./dist/${file}`, import.meta.url);
  const text = readFileSync(url, "utf8");
  if (!text.includes(from)) throw new Error(`${file}: "${from}" not found`);
  writeFileSync(url, text.replace(from, to));
}

// older browsers need the WebSocket address by name
change("index.html", "wss://catcostapretul.ro", "wss://test.catcostapretul.ro");
// keep the test copy out of search engines
change("_headers", "/*\n", "/*\n  X-Robots-Tag: noindex\n");
