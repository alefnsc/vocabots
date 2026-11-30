import { defineConfig, devices } from "@playwright/test";

// BASE_URL aponta os mesmos testes para produção: BASE_URL=https://... pnpm test:e2e
const baseURL = process.env.BASE_URL ?? "http://localhost:3210";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 720 },
    // PW_CHANNEL=chrome usa o Chrome instalado na máquina em vez do Chromium do Playwright.
    channel: process.env.PW_CHANNEL,
  },
  webServer: process.env.BASE_URL
    ? undefined
    : { command: "pnpm exec next dev -p 3210", url: baseURL, reuseExistingServer: true, timeout: 180_000 },
});
