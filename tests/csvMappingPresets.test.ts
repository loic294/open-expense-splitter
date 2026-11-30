import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";
import Database from "better-sqlite3";
import { Hono } from "hono";
import { createCsvMappingPresetsRouter } from "../server/src/app/routes/csvMappingPresets";
import { createSqliteD1Database } from "../server/src/platform/sql-adapter";
import type { HonoCtx } from "../server/src/app/types";
import { applyPresetMapping, emptyMapping, toMappedRows } from "../client/src/utils/csvImport";

function fixture() {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(readFileSync(new URL("../server/migrations/0001_initial.sql", import.meta.url), "utf8"));
  const migration = readFileSync(new URL("../server/migrations/0007_add_csv_mapping_presets.sql", import.meta.url), "utf8");
  sqlite.exec(migration);
  sqlite.exec(migration);
  sqlite.exec(`INSERT INTO users (id, auth0_id, email) VALUES
    ('user_owner', 'owner', 'owner@example.test'), ('user_other', 'other', 'other@example.test');`);
  const app = new Hono<HonoCtx>();
  app.use("*", async (c, next) => {
    const sub = c.req.header("x-test-user") || "owner";
    c.set("auth", sub === "anonymous" ? null : { sub, userId: `user_${sub}`, email: `${sub}@example.test` });
    await next();
  });
  app.route("/", createCsvMappingPresetsRouter({
    db: createSqliteD1Database(sqlite), frontendBaseUrl: "https://app.test",
  }));
  const request = (method: string, id = "", body?: unknown, user = "owner") =>
    app.request(`/api/spendings/import-presets${id ? `/${id}` : ""}`, {
      method, headers: { "Content-Type": "application/json", "x-test-user": user },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { sqlite, app, request };
}

test("mapping presets persist independently, update, and delete only for their owner", async () => {
  const f = fixture();
  try {
    const mapping = { ...emptyMapping(), amount: "Total", description: ["Merchant", "Memo"] };
    const response = await f.request("POST", "", { name: " Bank ", mapping });
    assert.equal(response.status, 201);
    const { preset } = await response.json();
    assert.equal(preset.name, "Bank");
    assert.deepEqual(preset.mapping, mapping);
    const second = await f.request("POST", "", { name: "Other export", mapping: { amount: "Cost" } });
    assert.equal(second.status, 201);
    assert.equal((await (await f.request("GET")).json()).presets.length, 2);
    assert.deepEqual((await (await f.request("GET", "", undefined, "other")).json()).presets, []);
    assert.equal((await f.request("PUT", preset.id, { name: "Stolen", mapping }, "other")).status, 404);
    assert.equal((await f.request("DELETE", preset.id, undefined, "other")).status, 404);
    const updated = { name: "New bank", mapping: { amount: "Cost", tags: ["Label", "More labels"], name: "" } };
    assert.equal((await f.request("PUT", preset.id, updated)).status, 200);
    const list = (await (await f.request("GET")).json()).presets;
    assert.deepEqual(list.find((item: { id: string }) => item.id === preset.id), { id: preset.id, ...updated });
    assert.equal((await f.request("DELETE", preset.id)).status, 200);
    assert.equal((await (await f.request("GET")).json()).presets.length, 1);
    assert.equal((await f.request("DELETE", preset.id)).status, 404);
  } finally {
    f.sqlite.close();
  }
});

test("preset routes reject anonymous access, malformed JSON, and invalid mapping values", async () => {
  const f = fixture();
  try {
    for (const method of ["GET", "POST", "PUT", "DELETE"]) {
      assert.equal((await f.request(method, method === "PUT" || method === "DELETE" ? "missing" : "", method === "GET" ? undefined : {}, "anonymous")).status, 401);
    }
    for (const body of [
      { name: " ", mapping: {} }, { name: "x".repeat(81), mapping: {} },
      { name: "Bank", mapping: { amount: 10 } },
      { name: "Bank", mapping: { amount: ["Total", null] } },
      { name: "Bank", mapping: { unexpected: "Column" } },
      { name: "Bank" }, null,
    ]) {
      assert.equal((await f.request("POST", "", body)).status, 400);
    }
    assert.equal((await f.request("PUT", "missing", { name: "Bank", mapping: {} })).status, 404);
    assert.equal((await f.app.request("/api/spendings/import-presets", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
    })).status, 400);
    assert.equal((await f.request("GET")).status, 200);
    assert.deepEqual((await (await f.request("GET")).json()).presets, []);
  } finally {
    f.sqlite.close();
  }
});

test("the stacked preset modal saves, reapplies, updates and deletes mappings without closing the import", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import TransactionSection from "./client/src/components/TransactionSection";
        const group = { id: "trip", name: "Trip", canEdit: true, members: [
          { id: "owner", name: "Alex", email: "alex@example.test" }
        ] };
        createRoot(document.getElementById("root")).render(<TransactionSection group={group} />);
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: { "import.meta.env": "{}" },
    plugins: [{
      name: "csv-presets-fixture",
      setup(build) {
        build.onResolve({ filter: /\/api$/ }, () => ({ path: "api", namespace: "fixture" }));
        build.onResolve({ filter: /NavbarActionsContext$/ }, () => ({ path: "navbar", namespace: "fixture" }));
        build.onResolve({ filter: /utils\/analytics$/ }, () => ({ path: "analytics", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "api" ? `
            const api = async (endpoint, options) => {
              const response = await fetch(endpoint, options);
              const data = await response.json();
              if (!response.ok) throw new Error(data.error);
              return data;
            };
            export const useApiCall = () => api;
          ` : path === "navbar" ? "export const useNavbarActionsTarget = () => null;"
            : "export const reportError = () => {}; export const trackEvent = () => {};",
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  const f = fixture();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let failSave = false;
    await page.route("http://presets.test/**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
      if (path.startsWith("/api/spendings/import-presets")) {
        if (failSave && req.method() === "PUT") {
          return route.fulfill({ status: 503, json: { error: "Preset storage unavailable" } });
        }
        const response = await f.app.request(path, {
          method: req.method(), headers: { "Content-Type": "application/json" },
          body: req.postData() || undefined,
        });
        return route.fulfill({ status: response.status, json: await response.json() });
      }
      if (path === "/api/spendings/import-mapping") return route.fulfill({ json: { mapping: {} } });
      if (path === "/api/batches/trip/emojis") return route.fulfill({ json: { category: {}, tag: {} } });
      if (path === "/api/spendings") return route.fulfill({ json: { spendings: [], categories: [], tags: [] } });
      throw new Error(`Unexpected request: ${req.method()} ${path}`);
    });
    await page.goto("http://presets.test");
    await page.addStyleTag({ content: "dialog.modal-open { display: block; }" });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.locator('input[type="file"]').setInputFiles({
      name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from("Total,Merchant,Memo\n12,Shop,Note\n"),
    });
    const importer = page.getByRole("dialog", { name: "Import transactions from CSV" });
    await expect(importer).toBeVisible();
    const field = (name: string) => importer.locator(".fieldset").filter({
      has: page.locator(".fieldset-legend").filter({ hasText: new RegExp(`^${name}$`) }),
    });
    await field("Description").locator("select").selectOption("Merchant");
    await field("Description").getByRole("button", { name: "Add another mapping" }).click();
    await field("Description").locator("select").nth(1).selectOption("Memo");
    const openPresets = async () => {
      await importer.getByRole("button", { name: "Mapping presets", exact: true }).click();
      const manager = page.getByRole("dialog", { name: "Mapping presets", exact: true });
      await expect(manager).toBeVisible();
      assert.equal(await manager.evaluate((element) => element.matches(":modal")), true);
      await expect(manager.getByText("Loading presets...")).toHaveCount(0);
      return manager;
    };
    let manager = await openPresets();
    await expect(manager.getByRole("button", { name: "Save as new" })).toBeDisabled();
    await manager.getByLabel("Preset name", { exact: true }).fill("Bank");
    await manager.getByRole("button", { name: "Save as new" }).click();
    await expect(manager.getByRole("status")).toHaveText("Preset saved.");
    await manager.getByRole("button", { name: "Close", exact: true }).click();
    await expect(importer).toBeVisible();
    await field("Amount").locator("select").selectOption("");
    manager = await openPresets();
    await manager.getByLabel("Saved preset").selectOption({ label: "Bank" });
    await manager.getByRole("button", { name: "Use preset", exact: true }).click();
    await expect(field("Amount").locator("select")).toHaveValue("Total");
    await expect(field("Description").locator("select")).toHaveCount(2);
    await expect(field("Description").locator("select").nth(0)).toHaveValue("Merchant");
    await expect(field("Description").locator("select").nth(1)).toHaveValue("Memo");
    await field("Name").locator("select").selectOption("Memo");
    manager = await openPresets();
    await manager.getByLabel("Saved preset").selectOption({ label: "Bank" });
    await manager.getByLabel("Preset name", { exact: true }).fill("Updated bank");
    failSave = true;
    await manager.getByRole("button", { name: "Update preset", exact: true }).click();
    await expect(manager.getByRole("alert")).toHaveText("Preset storage unavailable");
    await expect(manager.getByRole("button", { name: "Use preset" })).toBeEnabled();
    failSave = false;
    await manager.getByRole("button", { name: "Update preset", exact: true }).click();
    await expect(manager.getByRole("status")).toHaveText("Preset updated with the current mappings.");
    await page.keyboard.press("Escape");
    await expect(manager).toHaveCount(0);
    await expect(importer.getByRole("button", { name: "Mapping presets", exact: true })).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 900 });
    await field("Name").locator("select").selectOption("Merchant");
    manager = await openPresets();
    await manager.getByLabel("Saved preset").selectOption({ label: "Updated bank" });
    await manager.getByRole("button", { name: "Use preset", exact: true }).click();
    await expect(field("Name").locator("select")).toHaveValue("Memo");
    manager = await openPresets();
    await manager.getByLabel("Saved preset").selectOption({ label: "Updated bank" });
    await manager.getByRole("button", { name: "Delete preset", exact: true }).click();
    await expect(manager.getByText('Delete "Updated bank"? This cannot be undone.')).toBeVisible();
    await manager.getByRole("button", { name: "Keep preset", exact: true }).click();
    await expect(manager.getByRole("button", { name: "Confirm delete" })).toHaveCount(0);
    await manager.getByRole("button", { name: "Delete preset", exact: true }).click();
    await manager.getByRole("button", { name: "Confirm delete", exact: true }).click();
    await expect(manager.getByRole("status")).toHaveText("Preset deleted.");
    await expect(manager.getByLabel("Saved preset").locator("option")).toHaveCount(1);
    await manager.getByRole("button", { name: "Close", exact: true }).click();
    await expect(importer).toBeVisible();
    await expect(field("Name").locator("select")).toHaveValue("Memo");
    await f.request("POST", "", { name: "Old export", mapping: { amount: "Balance", description: ["Merchant", "Removed"] } });
    manager = await openPresets();
    await manager.getByLabel("Saved preset").selectOption({ label: "Old export" });
    await expect(manager.getByRole("status")).toContainText("Columns missing from this file: Balance, Removed");
    await manager.getByRole("button", { name: "Use preset", exact: true }).click();
    await expect(field("Amount").locator("select")).toHaveValue("");
    await expect(field("Description").locator("select")).toHaveCount(1);
    await expect(field("Description").locator("select")).toHaveValue("Merchant");
    await expect(importer.getByRole("button", { name: "Import", exact: true })).toBeDisabled();
  } finally {
    f.sqlite.close();
    await browser.close();
  }
});

test("applying presets preserves unmapped fields and multi-column order without guessing missing columns", () => {
  const headers = ["Total", "Merchant", "Memo", "Name", "Amount"];
  const mapping = applyPresetMapping(headers, {
    amount: "Missing total", name: "", description: ["Merchant", "Removed", "Memo"], tags: [],
  });
  assert.equal(mapping.amount, "");
  assert.equal(mapping.name, "");
  assert.equal(mapping.tags, "");
  assert.deepEqual(mapping.description, ["Merchant", "Memo"]);
  assert.deepEqual(toMappedRows({ headers, rows: [["12", "Shop", "Note", "Ignore", "99"]] }, mapping), [
    { description: "Shop, Note" },
  ]);
  assert.equal(applyPresetMapping(headers, { description: ["Removed", "Memo"] }).description, "Memo");
});
