import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

test("online authentication cannot leave the app loading forever; offline sessions remain usable", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { BrowserRouter, Routes, Route } from "react-router-dom";
        import AuthGuard from "./client/src/components/AuthGuard";
        createRoot(document.getElementById("root")).render(
          <BrowserRouter><Routes><Route element={<AuthGuard />}>
            <Route path="/" element={<h1>Saved expenses</h1>} />
          </Route></Routes></BrowserRouter>
        );
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    loader: { ".svg": "dataurl" },
    define: { "import.meta.env": "{}" },
    plugins: [{
      name: "session-fixture",
      setup(build) {
        build.onResolve({ filter: /^@auth0\/auth0-react$|offline\/context$/ }, (args) =>
          ({ path: args.path, namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "@auth0/auth0-react" ? `
            export const useAuth0 = () => ({ isLoading: true, error: undefined });
          ` : `
            export const useOffline = () => ({
              authenticated: !navigator.onLine, online: navigator.onLine
            });
          `,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.clock.install();
    await page.route("http://session.test/**", (route) => route.fulfill({
      contentType: "text/html",
      body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>`,
    }));
    await page.goto("http://session.test/");
    await expect(page.getByRole("status")).toContainText("Loading");
    await page.clock.fastForward(25_000);
    await expect(page.getByRole("status")).toHaveCount(0, { timeout: 1000 });
    await expect(page.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/login");
    await page.context().setOffline(true);
    await page.reload();
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await expect(page.getByRole("heading", { name: "Saved expenses" })).toBeVisible();
  } finally {
    await browser.close();
  }
});

test("online requests renew expired ID tokens, retry a 401 once, and stop on failed renewal or account changes", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { OfflineProvider, useOffline } from "./client/src/offline/context";
        function Probe() {
          const { apiCall } = useOffline();
          window.probe = () => apiCall("/api/probe");
          return <h1>Ready</h1>;
        }
        createRoot(document.getElementById("root")).render(<OfflineProvider><Probe /></OfflineProvider>);
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: { "import.meta.env": JSON.stringify({ PROD: true }) },
    plugins: [{
      name: "transport-fixture",
      setup(build) {
        build.onResolve({ filter: /^@auth0\/auth0-react$|^virtual:|(?:^\.\/|offline\/)engine$|^\.\/store$|utils\/analytics$/ }, (args) =>
          ({ path: args.path, namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "@auth0/auth0-react" ? `
            window.renewals = [];
            let token = "expired";
            const auth = {
              isAuthenticated: true, user: { sub: "email|original" },
              getAccessTokenSilently: async (options) => {
                window.renewals.push(options || {});
                if (options?.cacheMode === "off") {
                  if (location.search === "?expired-refresh") throw { error: "invalid_grant" };
                  token = "fresh";
                }
                return "access-token";
              },
              getIdTokenClaims: async () => ({
                sub: location.search === "?account-change" && token === "fresh" ? "email|other" : "email|original",
                __raw: token,
                exp: location.search === "?expired-id" && token === "expired" ? 1 : Date.now() / 1000 + 100
              })
            };
            export const useAuth0 = () => auth;
          ` : path.startsWith("virtual:") ? `
            export const useRegisterSW = () => ({
              needRefresh: [false], offlineReady: [false], updateServiceWorker: async () => {}
            });
          ` : path.endsWith("engine") ? `
            export class SyncError extends Error { constructor(message, status) { super(message); this.status = status; } }
            export const OFFLINE_CHANGED = "changed";
            export class OfflineClient {
              constructor(account, transport) { this.account = account; this.request = transport; }
              async sync() {}
            }
          ` : path === "./store" ? `
            export const readLocalData = async () => ({ queue: [], snapshot: { resources: {} } });
          ` : `export const reportError = () => {};`,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    for (const scenario of ["401", "expired-id", "permanent-401", "expired-refresh", "account-change"]) {
      const page = await browser.newPage();
      const tokens: string[] = [];
      await page.route("http://session.test/**", (route) => {
        if (new URL(route.request().url()).pathname === "/api/probe") {
          const token = route.request().headers().authorization;
          tokens.push(token);
          return route.fulfill(token === "Bearer fresh" && scenario !== "permanent-401"
            ? { json: { ok: true } }
            : { status: 401, json: { error: "Token expired" } });
        }
        return route.fulfill({
          contentType: "text/html",
          body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>`,
        });
      });
      await page.goto(`http://session.test/?${scenario}`);
      await expect(page.getByRole("heading", { name: "Ready" })).toBeVisible();
      const result = await page.evaluate(async () => {
        try {
          return await (window as unknown as { probe: () => Promise<unknown> }).probe();
        } catch (error) {
          return { error: String(error) };
        }
      });
      if (scenario === "401" || scenario === "expired-id") {
        assert.deepEqual(result, { ok: true }, scenario);
      } else {
        assert.match(String((result as { error: string }).error), /Sign in again|Account changed/, scenario);
      }
      assert.deepEqual(tokens, scenario === "expired-id" ? ["Bearer fresh"]
        : scenario === "expired-refresh" || scenario === "account-change" ? ["Bearer expired"]
        : ["Bearer expired", "Bearer fresh"], scenario);
      assert.equal(await page.evaluate(() =>
        (window as unknown as { renewals: { cacheMode?: string }[] }).renewals
          .filter((entry) => entry.cacheMode === "off").length), 1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
