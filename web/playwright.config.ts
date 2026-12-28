import { defineConfig } from "@playwright/test";

// Needs the game running: `docker compose up`, or `pnpm api` and `pnpm dev`.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  timeout: 40_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:5173", locale: "ro-RO", trace: "retain-on-failure" },
});
