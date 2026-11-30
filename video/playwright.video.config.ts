import { defineConfig, devices } from "@playwright/test";

// Captura do vídeo da demo: pnpm video (grava a URL de produção por padrão).
export default defineConfig({
  testDir: ".",
  testMatch: "captura.spec.ts",
  timeout: 300_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.BASE_URL ?? "https://vocabots.vercel.app",
    viewport: { width: 1280, height: 720 },
    channel: process.env.PW_CHANNEL,
  },
});
