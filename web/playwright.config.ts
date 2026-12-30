import { defineConfig } from "@playwright/test";

// Needs the game running: `pnpm dev`, or `docker compose up`.
// Against the test site: BASE_URL=https://test.catcostapretul.ro pnpm test:e2e
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  timeout: 40_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:5173", locale: "ro-RO", trace: "retain-on-failure" },
});
