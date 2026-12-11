import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "@playwright/test";

declare global {
  interface Window {
    offline?: {
      client?: { sync: () => Promise<void> };
      apiCall: (endpoint: string, options?: RequestInit) => Promise<unknown>;
    };
  }
}

test("offline banner recovers from an unauthorized snapshot without pending changes", async ({ page }) => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { OfflineProvider, useOffline } from "./client/src/offline/context";
        import OfflineStatus from "./client/src/components/OfflineStatus";
        function App() {
          const offline = useOffline();
          window.offline = offline;
          return <OfflineStatus />;
        }
        createRoot(document.getElementById("root")).render(
          <OfflineProvider><App /></OfflineProvider>
        );
      `,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    define: { "import.meta.env": JSON.stringify({ PROD: true }) },
    plugins: [{
      name: "browser-auth-fixture",
      setup(build) {
        build.onResolve({ filter: /^(@auth0\/auth0-react|virtual:pwa-register\/react)$/ }, (args) =>
          ({ path: args.path, namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          contents: args.path === "@auth0/auth0-react" ? `
            const auth = {
              isAuthenticated: true, user: { sub: "banner-test" },
              getAccessTokenSilently: async () => "access-token",
              getIdTokenClaims: async () => ({ sub: "banner-test", __raw: "id-token", exp: Date.now() / 1000 + 3600 }),
              loginWithRedirect: async () => {}
            };
            export const useAuth0 = () => auth;
          ` : `
            export const useRegisterSW = () => ({
              needRefresh: [false], offlineReady: [true],
              updateServiceWorker: async () => {}
            });
          `,
        }));
      },
    }],
  });
  let authorized = false;
  let snapshots = 0;
  await page.route("http://offline.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") {
      return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
    }
    assert.equal(route.request().headers().authorization, "Bearer id-token");
    if (path === "/api/auth/login") {
      return route.fulfill({ json: { userId: "user_banner-test" } });
    }
    assert.equal(path, "/api/offline/snapshot");
    snapshots++;
    return route.fulfill(authorized ? {
      json: { resources: { profile: { id: "user_banner-test" } }, cache: {} },
    } : { status: 401, json: { error: "Unauthorized" } });
  });
  await page.goto("http://offline.test");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.waitForFunction(() => !!window.offline?.client);
  await page.evaluate(async () => {
    try {
      await window.offline!.apiCall("/api/auth/login", { method: "POST" });
    } catch {
      // The first snapshot is deliberately rejected by the API fixture.
    }
  });
  const banner = page.getByRole("region", { name: "Offline and sync status" });
  await banner.getByRole("alert").waitFor();
  assert.match(await banner.innerText(), /Sign in again to sync/);
  await banner.getByRole("button", { name: "Sign in again", exact: true }).waitFor();
  const failedSnapshots = snapshots;
  authorized = true;
  await page.evaluate(async () => {
    window.dispatchEvent(new Event("focus"));
    await window.offline!.client!.sync();
  });
  assert.ok(snapshots > failedSnapshots, "Recovery must verify authentication with the server");
  await page.waitForFunction(() =>
    !document.querySelector('[aria-label="Offline and sync status"] [role="alert"]'),
    undefined, { timeout: 3000 });
  assert.match(await banner.innerText(), /Connected.*Ready for offline use/);
  authorized = false;
  await page.evaluate(async () => {
    window.dispatchEvent(new Event("focus"));
    await window.offline!.client!.sync().catch(() => {});
  });
  await banner.getByRole("alert").waitFor();
  assert.match(await banner.innerText(), /Sign in again to sync/);
  await banner.getByRole("button", { name: "Sync now", exact: true }).click();
  await banner.getByRole("button", { name: "Sync now", exact: true }).waitFor();
  assert.match(await banner.innerText(), /Sign in again to sync/);
  await banner.getByRole("button", { name: "Sign in again", exact: true }).waitFor();
  authorized = true;
  await page.evaluate(async () => {
    window.dispatchEvent(new Event("focus"));
    await window.offline!.client!.sync();
  });
  await page.waitForFunction(() =>
    !document.querySelector('[aria-label="Offline and sync status"] [role="alert"]'),
    undefined, { timeout: 3000 });
});
