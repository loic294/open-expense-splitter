import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const standalone = process.env.DOCS_STANDALONE === "true";

export default defineConfig({
  testDir: ".",
  outputDir: "../test-results/docs",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4175" },
  projects: [
    { name: "screenshots", testMatch: "docs-screenshots.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "desktop", testMatch: "docs.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testMatch: "docs.spec.ts", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
  ],
  webServer: {
    cwd: path.resolve(__dirname, ".."),
    command: standalone
      ? "npm exec --workspace=website -- wrangler dev --config ../docs/wrangler.jsonc --ip 127.0.0.1 --port 4175 --local"
      : "cd client && npx tsc && npx vite build && npm run preview -- --host 127.0.0.1 --port 4175 --strictPort",
    url: "http://127.0.0.1:4175",
    reuseExistingServer: false,
    timeout: 180000,
  },
});
