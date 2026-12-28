import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

export default defineConfig({
  testDir: ".",
  testMatch: "website.spec.ts",
  outputDir: "../test-results/website",
  workers: 2,
  use: { baseURL: "http://127.0.0.1:4322", reducedMotion: "reduce" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
  ],
  webServer: {
    cwd: path.resolve(__dirname, ".."),
    command: "npm run preview --workspace=website -- --port 4322",
    url: "http://127.0.0.1:4322",
    reuseExistingServer: false,
    timeout: 60000,
  },
});
