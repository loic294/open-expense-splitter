import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import "fake-indexeddb/auto";
import { analyticsDisabled, pageRoute, reportError, sanitizeAnalyticsPayload } from "../client/src/utils/analytics";
import { OfflineClient } from "../client/src/offline/engine";
import { updateLocalData, type Snapshot } from "../client/src/offline/store";

Object.defineProperty(globalThis, "navigator", { value: { doNotTrack: "0", globalPrivacyControl: false }, configurable: true });
Object.defineProperty(globalThis, "location", { value: new URL("https://open-expense-splitter.loicba.me/groups/private-id"), configurable: true });
Object.defineProperty(globalThis, "window", { value: {}, configurable: true });

test("tracker and privacy allowlists include production domains but exclude previews and self-hosted copies", () => {
  const html = readFileSync(new URL("../client/index.html", import.meta.url), "utf8");
  const domains = html.match(/data-domains="([^"]+)"/)?.[1].split(",");
  assert.deepEqual(domains, ["app.openexpensesplitter.com", "open-expense-splitter.loicba.me", "open-expense-splitter.pages.dev"]);
  const original = location;
  try {
    for (const hostname of [...domains, "preview.open-expense-splitter.pages.dev", "localhost", "127.0.0.1", "self-hosted.example"]) {
      Object.defineProperty(globalThis, "location", { value: new URL(`https://${hostname}/`), configurable: true });
      assert.equal(analyticsDisabled(), !domains.includes(hostname), hostname);
    }
  } finally {
    Object.defineProperty(globalThis, "location", { value: original, configurable: true });
  }
  assert.equal(pageRoute("/login?returnTo=private"), "/login");
  assert.equal(pageRoute("/about"), "/about");
});

test("successful expense actions reach Umami without expense or account details", () => {
  const result = sanitizeAnalyticsPayload("event", {
    website: "test", name: "expense_created", url: "/groups/private-id?token=secret",
    data: { name: "Private expense", amount: 123, email: "private@example.test", count: 1 },
  });
  assert.ok(result);
  assert.equal(result.name, "expense_created");
  assert.equal(result.url, "/groups/:id");
  assert.deepEqual(result.data, { count: 1 });
  assert.doesNotMatch(JSON.stringify(result), /Private|private|secret|123/);
});

test("Umami error reports retain debugging frames but not private error messages", () => {
  const result = sanitizeAnalyticsPayload("error", {
    website: "test", version: 1, eventId: "diagnostic-id", timestamp: 1,
    name: "TypeError", message: "Failed to save Private expense for private@example.test",
    stack: "TypeError: Private expense\n    at save (https://open-expense-splitter.loicba.me/assets/index-abc.js:12:34)",
    url: "/groups/private-id?token=secret", handled: false,
    tags: { source: "api", status: 500, email: "private@example.test" },
  });
  assert.ok(result);
  assert.equal(result.name, "TypeError");
  assert.match(String(result.stack), /index-abc\.js:12:34/);
  assert.doesNotMatch(JSON.stringify(result), /Private|private|secret|example\.test/);
});

test("DNT, GPC, identification, unknown events and arbitrary error fields stay blocked", () => {
  assert.equal(sanitizeAnalyticsPayload("identify", { id: "private-account" }), false);
  assert.equal(sanitizeAnalyticsPayload("event", { name: "private-click" }), false);
  Object.defineProperty(navigator, "doNotTrack", { value: "1", configurable: true });
  assert.equal(sanitizeAnalyticsPayload("event", { name: "expense_created" }), false);
  assert.equal(sanitizeAnalyticsPayload("error", {}), false);
  Object.defineProperty(navigator, "doNotTrack", { value: "0", configurable: true });
  Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
  assert.equal(sanitizeAnalyticsPayload("event", { url: "/privacy" }), false);
  Object.defineProperty(navigator, "globalPrivacyControl", { value: false, configurable: true });
});

test("durable local actions are counted once, sync replay is not, and imports count only success", async () => {
  const events: Record<string, unknown>[] = [];
  window.umami = {
    track: async (event, data) => {
      assert.equal(typeof event, "string");
      const payload = sanitizeAnalyticsPayload("event", { name: event, data, url: location.pathname });
      if (payload) events.push(payload);
    },
  };
  const account = crypto.randomUUID();
  const snapshot: Snapshot = {
    resources: { profile: { id: "private-user" } },
    cache: {
      "/api/groups": { batches: [{ id: "private-id", members: [{ id: "private-user" }] }] },
      "/api/spendings?batchId=private-id": { spendings: [] },
    },
  };
  await updateLocalData(account, (data) => { data.snapshot = snapshot; });
  let online = false;
  let failImport = false;
  const client = new OfflineClient(account, async (endpoint, options) => {
    if (endpoint === "/api/offline/sync") return { current: JSON.parse(String(options?.body)).value };
    if (endpoint === "/api/offline/snapshot") return snapshot;
    if (endpoint === "/api/spendings/import" && !failImport) return { imported: [{ name: "Private row 1" }, { name: "Private row 2" }] };
    throw new Error("Private import failure");
  }, () => online, () => {});
  const created = await client.request("/api/spendings", {
    method: "POST", body: JSON.stringify({ batchId: "private-id", name: "Private expense", amount: 123 }),
  });
  await client.request(`/api/spendings/${created.id}`, { method: "PATCH", body: JSON.stringify({ amount: 456 }) });
  await client.request(`/api/spendings/${created.id}`, { method: "DELETE" });
  assert.deepEqual(events.map((event) => event.name), ["expense_created", "expense_updated", "expense_deleted"]);
  online = true;
  await client.sync();
  assert.equal(events.length, 3);
  failImport = true;
  await assert.rejects(client.request("/api/spendings/import", { method: "POST" }));
  assert.equal(events.length, 3);
  failImport = false;
  await client.request("/api/spendings/import", { method: "POST" });
  assert.equal(events[3].name, "expenses_imported");
  assert.deepEqual(events[3].data, { count: 2 });
  assert.doesNotMatch(JSON.stringify(events), /Private|private|123|456/);
  delete window.umami;
});

test("handled errors are reported once with sanitized diagnostic context", () => {
  const reports: Record<string, unknown>[] = [];
  window.umami = {
    track: async () => {},
    captureException: async (error, options) => {
      const result = sanitizeAnalyticsPayload("error", { name: error instanceof Error ? error.name : "Error", tags: options.tags });
      if (result) reports.push(result);
    },
  };
  const error = new Error("Private expense for private@example.test");
  reportError(error, { source: "api", endpoint: "/api/spendings/private-id?email=private", status: 500, method: "POST", requestId: "web_1795896000000_abcdef" });
  reportError(error, { source: "sync" });
  assert.equal(reports.length, 1);
  assert.deepEqual(reports[0].tags, {
    source: "api", endpoint: "/api/spendings/:id", method: "POST", status: "500", requestId: "web_1795896000000_abcdef",
  });
  assert.doesNotMatch(JSON.stringify(reports), /Private|private|example\.test/);
  delete window.umami;
});
