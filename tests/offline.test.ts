import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import Database from "better-sqlite3";
import { createApiApp } from "../server/src/app/createApiApp";
import { createSqliteD1Database } from "../server/src/platform/sql-adapter";
import { OfflineClient, SyncError } from "../client/src/offline/engine";
import { readLocalData, updateLocalData, type Snapshot } from "../client/src/offline/store";
import { parseCustomTheme } from "../server/src/app/utils/themes";

function fixture() {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  for (const name of readdirSync(new URL("../server/migrations/", import.meta.url)).sort()) {
    // The current initial schema already contains the column from this legacy migration.
    if (name === "0002_add_tags_to_spendings.sql") continue;
    db.exec(readFileSync(new URL(`../server/migrations/${name}`, import.meta.url), "utf8"));
  }
  db.exec(`
    INSERT INTO users (id, auth0_id, email, name) VALUES ('user_alice', 'alice', 'alice@example.test', 'Alice'), ('user_bob', 'bob', 'bob@example.test', 'Bob');
    INSERT INTO batches (id, owner_id, name) VALUES ('trip', 'user_alice', 'Trip');
    INSERT INTO batch_members (id, batch_id, user_id) VALUES ('member', 'trip', 'user_alice');
  `);
  const d1 = createSqliteD1Database(db);
  const app = createApiApp({
    db: d1,
    verifyToken: async (sub) => ({ sub, userId: `user_${sub}`, email: `${sub}@example.test` }),
    getAllowedCorsOrigins: () => ["http://localhost"],
    getFrontendBaseUrl: () => "http://localhost",
    appName: "test", healthMessage: "test", runtime: "test",
  });
  let connected = true;
  const transport = async (endpoint: string, options: RequestInit = {}) => {
    if (!connected) throw new TypeError("Network unavailable");
    const response = await app.request(endpoint, {
      ...options, headers: { Authorization: "Bearer alice", "Content-Type": "application/json" },
    });
    const body = await response.json();
    if (!response.ok) throw new SyncError(body.error, response.status, body.current);
    return body;
  };
  const account = crypto.randomUUID();
  const client = () => new OfflineClient(account, transport, () => connected, () => {});
  return { db, d1, app, account, transport, client, setConnected: (value: boolean) => { connected = value; } };
}

const expense = {
  batchId: "trip", amount: 12.5, name: "Train", description: "Tickets",
  currency: "EUR", transactionDate: "2026-11-28", category: "Travel",
  tags: '"Paris, Amsterdam", Trip', paidById: "user_alice", splitType: "equal",
  splitData: { includedMemberIds: ["user_alice"], values: {} },
};

test("membership saves preserve an omitted group description", async () => {
  const f = fixture();
  try {
    f.db.prepare("UPDATE batches SET description = ? WHERE id = ?").run("Keep these details", "trip");
    const saved = await f.transport("/api/groups/trip", {
      method: "PATCH",
      body: JSON.stringify({
        name: "Trip", emoji: "T", memberIds: ["user_alice"],
        temporaryMembers: [{ name: "Guest", email: "guest@example.test" }],
      }),
    });
    assert.equal(saved.description, "Keep these details");
    assert.ok(saved.members.some((member: { is_temporary?: number; id: string }) =>
      member.is_temporary && member.id));
    const cleared = await f.transport("/api/groups/trip", {
      method: "PATCH",
      body: JSON.stringify({ name: "Trip", emoji: "T", description: "", memberIds: ["user_alice"] }),
    });
    assert.equal(cleared.description, null);
  } finally {
    f.db.close();
  }
});

test("custom user themes and group themes survive offline reload and replay without membership changes", async () => {
  const f = fixture();
  try {
    const css = readFileSync(new URL("./fixtures/daisyui-theme.css", import.meta.url), "utf8");
    assert.equal(parseCustomTheme(css)["--color-primary"], "oklch(54% 0.245 262.881)");
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    const profile = await client.request("/api/me");
    await client.request("/api/me", { method: "PATCH", body: JSON.stringify({
      ...profile, theme: "custom", custom_theme: css, override_group_theme: 1,
    }) });
    await client.request("/api/groups/trip/theme", { method: "PUT", body: JSON.stringify({ theme: "forest" }) });
    const reloaded = f.client();
    assert.equal((await reloaded.request("/api/me")).custom_theme, css);
    assert.equal((await reloaded.request("/api/groups")).batches[0].theme, "forest");
    f.setConnected(true);
    await reloaded.sync();
    assert.equal(f.db.prepare("SELECT theme, override_group_theme FROM users WHERE id = 'user_alice'").get().theme, "custom");
    assert.equal(f.db.prepare("SELECT theme FROM batches WHERE id = 'trip'").get().theme, "forest");
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM batch_members").get().count, 1);
    const request = (token: string, theme: string) => f.app.request("/api/groups/trip/theme", {
      method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ theme }),
    });
    assert.equal((await request("bob", "dark")).status, 403);
    assert.equal((await request("alice", "custom")).status, 400);
    assert.equal((await request("alice", "dark")).status, 200);
    assert.equal(f.db.prepare("SELECT theme FROM batches WHERE id = 'trip'").get().theme, "dark");
    const updated = await f.app.request("/api/me", {
      method: "PATCH", headers: { Authorization: "Bearer alice", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alice", email: "alice@example.test", theme: "dark" }),
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).custom_theme, css);
  } finally { f.db.close(); }
});

test("theme CSS rejects page styles, network references, scripts and incomplete palettes", async () => {
  const f = fixture();
  try {
    for (const css of [
      "body { color: red; }",
      '@import "https://example.test/theme.css";',
      '--color-primary: url("https://example.test/image");',
      '--color-primary: #FFC700;',
      '</style><script>alert(1)</script>',
    ]) {
      assert.throws(() => parseCustomTheme(css));
      const response = await f.app.request("/api/me", {
        method: "PATCH", headers: { Authorization: "Bearer alice", "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Alice", email: "alice@example.test", theme: "custom", custom_theme: css }),
      });
      assert.equal(response.status, 400);
    }
    const profile = f.db.prepare("SELECT * FROM users WHERE id = 'user_alice'").get();
    const response = await f.app.request("/api/offline/sync", {
      method: "POST", headers: { Authorization: "Bearer alice", "Content-Type": "application/json" },
      body: JSON.stringify({ id: "bad-theme", resource: "profile", base: profile,
        value: { ...profile, theme: "custom", custom_theme: "body { color: red; }" } }),
    });
    assert.equal(response.status, 400);
    assert.equal(f.db.prepare("SELECT theme FROM users WHERE id = 'user_alice'").get().theme, "system");
  } finally { f.db.close(); }
});

test("offline create/edit/delete survives reload, replays in order, and isolates accounts", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    const created = await client.request("/api/spendings", { method: "POST", body: JSON.stringify(expense) });
    await client.request(`/api/spendings/${created.id}`, { method: "PATCH", body: JSON.stringify({ ...expense, amount: 18 }) });
    const reloaded = f.client();
    const saved = await reloaded.request("/api/spendings?batchId=trip");
    assert.equal(saved.spendings[0].amount, 18);
    assert.deepEqual(saved.tags, ["Paris, Amsterdam", "Trip"]);
    assert.equal((await readLocalData(f.account)).queue.length, 2);
    assert.equal((await readLocalData("different-account")).queue.length, 0);
    f.setConnected(true);
    await reloaded.sync();
    assert.equal(f.db.prepare("SELECT amount FROM spendings").get().amount, 18);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM spendings").get().count, 1);
    assert.equal((await readLocalData(f.account)).queue.length, 0);
    f.setConnected(false);
    await reloaded.request(`/api/spendings/${created.id}`, { method: "DELETE" });
    assert.equal((await f.client().request("/api/spendings?batchId=trip")).total, 0);
    f.setConnected(true);
    await reloaded.sync();
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM spendings").get().count, 0);
  } finally { f.db.close(); }
});

test("server edits pause replay, keep local explicitly rebases, and server choice discards dependent edits", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    await client.request("/api/spendings", { method: "POST", body: JSON.stringify(expense) });
    await client.sync();
    const id = f.db.prepare("SELECT id FROM spendings").get().id;
    f.setConnected(false);
    await client.request(`/api/spendings/${id}`, { method: "PATCH", body: JSON.stringify({ ...expense, amount: 20 }) });
    f.db.prepare("UPDATE spendings SET amount = 30 WHERE id = ?").run(id);
    f.setConnected(true);
    await client.sync();
    let pending = (await readLocalData(f.account)).queue;
    assert.equal(pending[0].conflict, true);
    assert.equal(pending[0].server?.amount, 30);
    assert.equal(f.db.prepare("SELECT amount FROM spendings").get().amount, 30);
    await client.resolve(pending[0].id, "local");
    assert.equal(f.db.prepare("SELECT amount FROM spendings").get().amount, 20);
    f.setConnected(false);
    await client.request(`/api/spendings/${id}`, { method: "PATCH", body: JSON.stringify({ ...expense, amount: 40 }) });
    await client.request(`/api/spendings/${id}`, { method: "PATCH", body: JSON.stringify({ ...expense, amount: 50 }) });
    f.db.prepare("UPDATE spendings SET amount = 60 WHERE id = ?").run(id);
    f.setConnected(true);
    await client.sync();
    pending = (await readLocalData(f.account)).queue;
    await client.resolve(pending[0].id, "server");
    assert.equal((await readLocalData(f.account)).queue.length, 0);
    assert.equal((await client.request("/api/spendings?batchId=trip")).spendings[0].amount, 60);
  } finally { f.db.close(); }
});

test("lost responses can be replayed without duplicate creation or overwriting a later edit", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    await client.request("/api/spendings", { method: "POST", body: JSON.stringify(expense) });
    const op = (await readLocalData(f.account)).queue[0];
    f.setConnected(true);
    await f.transport("/api/offline/sync", { method: "POST", body: JSON.stringify(op) });
    f.db.prepare("UPDATE spendings SET amount = 99").run();
    await client.sync();
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM spendings").get().count, 1);
    assert.equal(f.db.prepare("SELECT amount FROM spendings").get().amount, 99);
    assert.equal((await readLocalData(f.account)).queue.length, 0);
  } finally { f.db.close(); }
});

test("profile, group details, emoji and display settings work offline; membership and imports do not", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    await client.request("/api/me", { method: "PATCH", body: JSON.stringify({ name: "Alice offline", email: "alice@example.test", picture: "" }) });
    await client.request("/api/groups/trip", { method: "PATCH", body: JSON.stringify({ name: "Holiday", emoji: "T", memberIds: ["user_alice"], temporaryMembers: [], inviteEmails: [] }) });
    await client.request("/api/batches/trip/currency-preference", { method: "PUT", body: JSON.stringify({ currency: "CAD" }) });
    await client.request("/api/groups/trip/column-visibility", { method: "PUT", body: JSON.stringify({ visibleColumns: ["name", "amount"] }) });
    await client.request("/api/batches/trip/emojis", { method: "POST", body: JSON.stringify({ type: "tag", name: "Paris, Amsterdam", emoji: "T" }) });
    await client.request("/api/spendings/import-mapping", { method: "PUT", body: JSON.stringify({ mapping: { amount: "Cost" } }) });
    assert.equal((await client.request("/api/me")).name, "Alice offline");
    assert.equal((await client.request("/api/groups")).batches[0].name, "Holiday");
    assert.equal((await client.request("/api/batches/trip/currency-preference")).currency, "CAD");
    await assert.rejects(client.request("/api/groups/trip", { method: "PATCH", body: JSON.stringify({ name: "Holiday", memberIds: ["user_alice", "user_bob"], temporaryMembers: [] }) }), /internet/);
    await assert.rejects(client.request("/api/spendings/import", { method: "POST", body: "{}" }), /internet/);
    f.setConnected(true);
    await client.sync();
    assert.equal((await readLocalData(f.account)).queue.length, 0);
    assert.equal(f.db.prepare("SELECT name FROM users WHERE id='user_alice'").get().name, "Alice offline");
    assert.equal(f.db.prepare("SELECT name FROM batches").get().name, "Holiday");
    assert.equal(f.db.prepare("SELECT currency FROM batch_user_currency_preferences").get().currency, "CAD");
    assert.equal(f.db.prepare("SELECT visible_columns FROM group_column_visibility").get().visible_columns, "name,amount");
    assert.deepEqual((await client.request("/api/groups")).batches[0].visibleColumns, ["name", "amount"]);
    assert.equal(f.db.prepare("SELECT name FROM category_tag_emojis").get().name, "Paris, Amsterdam");
  } finally { f.db.close(); }
});

test("a concurrent edit between comparison and write cannot slip past the SQL precondition", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    await client.request("/api/me", { method: "PATCH", body: JSON.stringify({ name: "Offline", email: "alice@example.test", picture: "" }) });
    const originalBatch = f.d1.batch.bind(f.d1);
    f.d1.batch = async (statements) => {
      f.db.prepare("UPDATE users SET name = 'Other device' WHERE id = 'user_alice'").run();
      return originalBatch(statements);
    };
    f.setConnected(true);
    await client.sync();
    assert.equal((await readLocalData(f.account)).queue[0].conflict, true);
    assert.equal(f.db.prepare("SELECT name FROM users WHERE id='user_alice'").get().name, "Other device");
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM offline_operations").get().count, 0);
  } finally { f.db.close(); }
});

test("removed access and authentication failures retain work without replaying it for another user", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    await client.request("/api/spendings", { method: "POST", body: JSON.stringify(expense) });
    const op = (await readLocalData(f.account)).queue[0];
    const unauthorized = await f.app.request("/api/offline/sync", { method: "POST", headers: { Authorization: "Bearer bob", "Content-Type": "application/json" }, body: JSON.stringify(op) });
    assert.equal(unauthorized.status, 403);
    f.db.prepare("UPDATE batches SET owner_id='user_bob'").run();
    f.db.prepare("DELETE FROM batch_members").run();
    f.setConnected(true);
    await client.sync();
    assert.match((await readLocalData(f.account)).queue[0].error!, /access/);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM spendings").get().count, 0);
  } finally { f.db.close(); }
});

test("a failed local transaction never reports or partially saves an operation", async () => {
  const account = crypto.randomUUID();
  await assert.rejects(updateLocalData(account, (data) => {
    data.snapshot = { resources: {}, cache: { partial: true } } as Snapshot;
    throw new Error("Local failure");
  }), /Local failure/);
  assert.deepEqual((await readLocalData(account)).snapshot.cache, {});
});

test("temporary server failures retry without losing work; signing in resumes an authentication pause", async () => {
  const f = fixture();
  try {
    let failure: number | undefined;
    const client = new OfflineClient(f.account, async (endpoint, options) => {
      if (endpoint === "/api/offline/sync" && failure) throw new SyncError("Temporary failure", failure);
      return f.transport(endpoint, options);
    }, () => true, () => {});
    await client.refresh();
    failure = 503;
    await client.request("/api/spendings", { method: "POST", body: JSON.stringify(expense) });
    await client.sync();
    assert.equal((await readLocalData(f.account)).queue[0].error, undefined);
    failure = 401;
    await client.sync();
    assert.equal((await readLocalData(f.account)).queue[0].errorStatus, 401);
    failure = undefined;
    await client.resumeAfterSignIn();
    assert.equal((await readLocalData(f.account)).queue.length, 0);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM spendings").get().count, 1);
  } finally { f.db.close(); }
});

test("login timestamp touches do not cause false conflicts and anonymous replay is rejected", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    f.setConnected(false);
    await client.request("/api/me", { method: "PATCH", body: JSON.stringify({ name: "New name", email: "alice@example.test", picture: "" }) });
    f.db.prepare("UPDATE users SET updated_at = '2030-01-01' WHERE id='user_alice'").run();
    f.setConnected(true);
    await client.sync();
    assert.equal((await readLocalData(f.account)).queue.length, 0);
    const response = await f.app.request("/api/offline/sync", { method: "POST", body: "{}" });
    assert.equal(response.status, 401);
  } finally { f.db.close(); }
});

test("successful snapshot recovery clears stale sync errors but preserves paused edits", async () => {
  const f = fixture();
  try {
    const client = f.client();
    await client.refresh();
    await updateLocalData(f.account, (data) => { data.syncError = "Unauthorized"; });
    await client.sync();
    assert.equal((await readLocalData(f.account)).syncError, undefined);
    f.setConnected(false);
    await client.request("/api/spendings", { method: "POST", body: JSON.stringify(expense) });
    await updateLocalData(f.account, (data) => {
      data.syncError = "Unauthorized";
      data.queue[0].error = "Unauthorized";
      data.queue[0].errorStatus = 401;
    });
    f.setConnected(true);
    await client.refresh();
    assert.equal((await readLocalData(f.account)).syncError, "Unauthorized");
    assert.equal((await readLocalData(f.account)).queue[0].errorStatus, 401);
    await client.resumeAfterSignIn();
    assert.equal((await readLocalData(f.account)).queue.length, 0);
    assert.equal((await readLocalData(f.account)).syncError, undefined);
  } finally { f.db.close(); }
});
