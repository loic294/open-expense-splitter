import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

test("the old address preserves destinations and blocks moving before offline changes sync", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { MemoryRouter } from "react-router-dom";
        import DomainMigrationNotice from "./client/src/components/DomainMigrationNotice";
        createRoot(document.getElementById("root")).render(
          <MemoryRouter initialEntries={[location.pathname + location.search + location.hash]}>
            <DomainMigrationNotice />
          </MemoryRouter>
        );
      `,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    define: { "import.meta.env.VITE_CANONICAL_APP_URL": JSON.stringify("https://app.openexpensesplitter.com") },
    plugins: [{
      name: "migration-offline-state",
      setup(build) {
        build.onResolve({ filter: /offline\/context$/ }, () => ({ path: "offline", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: "export const useOffline = () => window.offlineState;",
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    let state: object = { authenticated: true, online: true, data: { queue: [] } };
    await page.route("**/*", (route) => route.fulfill({
      contentType: "text/html",
      body: `<div id="root"></div><script>window.offlineState=${JSON.stringify(state)};</script><script>${bundle.outputFiles[0].text}</script>`,
    }));
    await page.goto("https://open-expense-splitter.loicba.me/groups/trip?view=reports#balances");
    const link = page.getByRole("link", { name: "Open the new app" });
    await expect(link).toHaveAttribute("href", "https://app.openexpensesplitter.com/groups/trip?view=reports#balances");
    await page.goto("https://open-expense-splitter.loicba.me/home");
    await expect(link).toHaveAttribute("href", "https://app.openexpensesplitter.com/");

    for (state of [
      { authenticated: true, online: true, data: { queue: [{ id: "pending" }] } },
      { authenticated: true, online: true, data: { queue: [], syncError: "Resolve a conflict" } },
      { authenticated: true, online: true, data: null },
      { authenticated: true, online: false, data: { queue: [] } },
    ]) {
      await page.reload();
      await expect(link).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Sync online before moving" })).toBeDisabled();
      expect(page.url()).toBe("https://open-expense-splitter.loicba.me/home");
    }

    state = { authenticated: false, online: true, data: null };
    await page.reload();
    await expect(link).toBeVisible();
    await expect(page.getByText(/every old device and account/)).toBeVisible();
    await page.goto("https://app.openexpensesplitter.com/");
    await expect(page.getByRole("complementary", { name: "New app address" })).toHaveCount(0);
  } finally {
    await browser.close();
  }
});
