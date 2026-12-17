import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import Database from "better-sqlite3";
import { createApiApp } from "../server/src/app/createApiApp";
import { createSqliteD1Database } from "../server/src/platform/sql-adapter";
import { allocateSplitValues, splitValidationError } from "../server/src/app/utils/splitValidation";
import { localCalendarDate, normalizeCsvDate } from "../server/src/app/utils/csvDates";
import { parseSplitFromCsv, sanitizeImportRow } from "../server/src/app/utils/csvSanitize";
import { sanitizeMappedRows } from "../client/src/utils/csvImport";
import { avatarColors, avatarIdentity } from "../client/src/utils/avatars";
import { OfflineClient } from "../client/src/offline/engine";
import { readLocalData } from "../client/src/offline/store";

const members = [
  { id: "user_alice", name: "Alice", email: "alice@example.test" },
  { id: "user_bob", name: "Bob", email: "bob@example.test" },
  { id: "temp_casey", name: "Casey", email: null },
];
const ids = members.map((member) => member.id);

function fixture() {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  for (const name of readdirSync(new URL("../server/migrations/", import.meta.url)).sort()) {
    if (name !== "0002_add_tags_to_spendings.sql") {
      db.exec(readFileSync(new URL(`../server/migrations/${name}`, import.meta.url), "utf8"));
    }
  }
  db.exec(`INSERT INTO users (id, auth0_id, email, name, picture) VALUES
    ('user_alice', 'alice', 'alice@example.test', 'Alice', ''),
    ('user_bob', 'bob', 'bob@example.test', 'Bob', NULL);
    INSERT INTO batches (id, owner_id, name) VALUES ('trip', 'user_alice', 'Trip');
    INSERT INTO batch_members (id, batch_id, user_id) VALUES
    ('alice_trip', 'trip', 'user_alice'), ('bob_trip', 'trip', 'user_bob');
    INSERT INTO batch_temporary_members (id, batch_id, name, created_by_user_id)
    VALUES ('temp_casey', 'trip', 'Casey', 'user_alice');`);
  const app = createApiApp({
    db: createSqliteD1Database(db),
    verifyToken: async (sub) => ({
      sub, userId: `user_${sub}`, email: `${sub}@example.test`, name: sub,
      picture: "https://images.example.test/avatar.png",
    }),
    getAllowedCorsOrigins: () => [], getFrontendBaseUrl: () => "https://app.test",
    appName: "test", healthMessage: "test", runtime: "test",
  });
  const request = (path: string, method = "GET", body?: unknown, user = "alice") => app.request(path, {
    method, headers: { Authorization: `Bearer ${user}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { db, request };
}

test("three-way split defaults preserve every cent and percentage point and reject invalid allocations", () => {
  for (const total of [100, 10, 0.01, 0, -10, 10.001, 10.005]) {
    const values = allocateSplitValues(ids, total);
    assert.equal(Object.values(values).reduce((sum, value) => sum + Math.round(value * 100), 0), Math.round(Math.abs(total) * 100));
    assert.equal(splitValidationError(total, "amount", { includedMemberIds: ids, values }, ids), undefined);
  }
  assert.deepEqual(allocateSplitValues(ids, 100), { user_alice: 33.34, user_bob: 33.33, temp_casey: 33.33 });
  const manyPeople = Array.from({ length: 200 }, (_, index) => String(index));
  const manyShares = allocateSplitValues(manyPeople, 1, Object.fromEntries(manyPeople.map((id) => [id, 0.5])));
  assert.equal(Object.values(manyShares).reduce((sum, value) => sum + Math.round(value * 100), 0), 100);
  assert.ok(Object.values(manyShares).every((value) => value >= 0));
  assert.match(splitValidationError(10, "percent", { includedMemberIds: ids, values: Object.fromEntries(ids.map((id) => [id, 33.33])) }, ids)!, /100/);
  for (const values of [{ user_alice: NaN }, { user_alice: -1 }, { outsider: 10 }]) {
    assert.ok(splitValidationError(10, "amount", { includedMemberIds: ids, values }, ids));
  }
  assert.ok(splitValidationError(10, "equal", { includedMemberIds: [], values: {} }, ids));
});

test("CSV date defaults and selected numeric order agree in preview and persisted normalization", () => {
  const dayFirst = { referenceDate: "2032-12-31", dateFormat: "day-first" as const };
  const monthFirst = { ...dayFirst, dateFormat: "month-first" as const };
  assert.equal(normalizeCsvDate("03/04", dayFirst), "2032-04-03");
  assert.equal(normalizeCsvDate("03/04", monthFirst), "2032-03-04");
  assert.equal(normalizeCsvDate("29/02", dayFirst), "2032-02-29");
  assert.equal(normalizeCsvDate("", dayFirst), "2032-12-31");
  assert.equal(normalizeCsvDate(undefined, { ...dayFirst, referenceDate: "2033-01-01" }), "2033-01-01");
  assert.equal(normalizeCsvDate("2020-06-15T23:00:00-10:00", dayFirst), "2020-06-15");
  for (const value of ["31/04", "29/02/2031", "2026-02-30", "not a date"]) {
    assert.throws(() => normalizeCsvDate(value, dayFirst));
  }
  const rows = [{ amount: "12", transactionDate: "03/04" }, { amount: "5" }];
  const preview = sanitizeMappedRows(rows, monthFirst);
  assert.deepEqual(preview.map((row) => row.transactionDate), rows.map((row) => sanitizeImportRow(row, members, ids[0], monthFirst)?.transactionDate));
  const local = new Date(2032, 0, 1, 0, 1);
  assert.equal(localCalendarDate(local), "2032-01-01");
});

test("CSV defaults affect only missing people and invalid explicit people never fall back", () => {
  assert.equal(sanitizeImportRow({ amount: "10", paidById: "Casey" }, members, ids[0])?.paidById, ids[2]);
  assert.deepEqual(parseSplitFromCsv(null, null, members, {}, [ids[1]], 10).data?.includedMemberIds, [ids[1]]);
  assert.deepEqual(parseSplitFromCsv(null, "Alice;Casey", members, {}, [ids[1]], 10), {
    type: "equal", data: { includedMemberIds: [ids[0], ids[2]], values: {} },
  });
  assert.equal(parseSplitFromCsv("25%;75%", "A;B", members, { A: ids[0], B: ids[1] }, [], 10).type, "percent");
  for (const [values, people] of [
    ["5;5", "Alice;Unknown"], ["1", ""], ["20%;30%", "Alice;Bob"],
    ["5", "Alice;Bob"], ["5;4", "Alice;Bob"], ["5%;5", "Alice;Bob"],
  ]) assert.throws(() => parseSplitFromCsv(values, people, members, {}, ids, 10));
  assert.throws(() => parseSplitFromCsv(null, null, members, {}, [], 10));
  assert.throws(() => parseSplitFromCsv("10", "A", members, { A: "outsider" }, ids, 10));
});

test("avatar colors are distinct within twelve members, deterministic, and contrast with white", () => {
  const memberIds = Array.from({ length: 12 }, (_, index) => `member_${index}`);
  const identities = memberIds.map((id) => avatarIdentity(id, "trip", memberIds));
  assert.equal(new Set(identities.map((identity) => identity.background)).size, 12);
  assert.deepEqual(avatarIdentity(memberIds[0], "trip", memberIds), avatarIdentity(memberIds[0], "trip", [...memberIds].reverse()));
  assert.notEqual(avatarIdentity(memberIds[0], "trip", memberIds).background, avatarIdentity(memberIds[0], "other", memberIds).background);
  const larger = [...memberIds, "member_extra"];
  assert.equal(new Set(larger.map((id) => avatarIdentity(id, "trip", larger).identifier)).size, 13);
  for (const color of avatarColors) {
    const rgb = color.slice(1).match(/../g)!.map((part) => parseInt(part, 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    assert.ok(1.05 / (luminance + 0.05) >= 4.5, color);
  }
});

test("normal API writes and offline sync enforce split totals without breaking drafts or partial updates", async () => {
  const f = fixture();
  try {
    const input = {
      batchId: "trip", amount: 10, name: "Lunch", paidById: ids[0], currency: "USD",
      splitType: "amount", splitData: { includedMemberIds: ids, values: allocateSplitValues(ids, 10) },
    };
    const response = await f.request("/api/spendings", "POST", input);
    assert.equal(response.status, 201);
    const { spending } = await response.json();
    assert.equal((await f.request(`/api/spendings/${spending.id}`, "PATCH", { name: "Dinner" })).status, 200);
    assert.equal((await f.request(`/api/spendings/${spending.id}`, "PATCH", { amount: 12 })).status, 400);
    assert.equal((await f.request("/api/spendings", "POST", { ...input, splitType: "percent" })).status, 400);
    assert.equal((await f.request("/api/spendings", "POST", { batchId: "trip", amount: 0 })).status, 201);
    const snapshot = await (await f.request("/api/offline/snapshot")).json();
    const base = snapshot.resources[`spending:${spending.id}`];
    assert.equal((await f.request("/api/offline/sync", "POST", {
      id: "invalid_split", resource: `spending:${spending.id}`, base, value: { ...base, amount: 12 },
    })).status, 400);
    assert.equal((await f.request("/api/spendings", "POST", {
      ...input, amount: -10, splitType: "percent",
      splitData: { includedMemberIds: ids.slice(0, 2), values: { [ids[0]]: 100, [ids[1]]: 0 } },
    })).status, 201);
  } finally { f.db.close(); }
});

test("CSV import persists preview dates and selected participants and rejects invalid imports atomically", async () => {
  const f = fixture();
  try {
    const input = {
      batchId: "trip", defaultMemberIds: [ids[1]],
      dateOptions: { referenceDate: "2032-12-31", dateFormat: "month-first" },
      rows: [{ amount: 10, transactionDate: "03/04" }, { amount: 12, splitPeople: "Alice;Casey" }],
    };
    const response = await f.request("/api/spendings/import", "POST", input);
    assert.equal(response.status, 200);
    const { imported } = await response.json();
    assert.deepEqual(imported.find((row: { amount: number }) => row.amount === 10).split_data.includedMemberIds, [ids[1]]);
    assert.equal(imported.find((row: { amount: number }) => row.amount === 10).transaction_date.slice(0, 10), "2032-03-04");
    assert.deepEqual(imported.find((row: { amount: number }) => row.amount === 12).split_data.includedMemberIds, [ids[0], ids[2]]);
    assert.equal(imported.find((row: { amount: number }) => row.amount === 12).transaction_date.slice(0, 10), "2032-12-31");
    for (const changed of [
      { defaultMemberIds: ["outsider"] }, { defaultMemberIds: [] },
      { rows: [{ amount: 2 }, { amount: 3, transactionDate: "02/30" }] },
      { rows: [{ amount: 2 }, { amount: 3, splitPeople: "Unknown" }] },
    ]) assert.equal((await f.request("/api/spendings/import", "POST", { ...input, ...changed })).status, 400);
    assert.equal((f.db.prepare("SELECT COUNT(*) AS count FROM spendings").get() as { count: number }).count, 2);
  } finally { f.db.close(); }
});

test("login imports only verified profile pictures and only new accounts receive automatic onboarding", async () => {
  const f = fixture();
  try {
    assert.equal((await (await f.request("/api/me")).json()).onboarding_completed, 1);
    await f.request("/api/auth/login", "POST", { picture: "https://untrusted.test/image" });
    assert.equal((await (await f.request("/api/me")).json()).picture, "https://images.example.test/avatar.png");
    await f.request("/api/me", "PATCH", { email: "alice@example.test", name: "Custom name", picture: "https://custom.test/picture.png" });
    await f.request("/api/auth/login", "POST");
    assert.equal((await (await f.request("/api/me")).json()).picture, "https://custom.test/picture.png");
    await f.request("/api/auth/login", "POST", undefined, "new");
    assert.equal((await (await f.request("/api/me", "GET", undefined, "new")).json()).onboarding_completed, 0);
    const complete = await f.request("/api/me/onboarding", "POST", undefined, "new");
    assert.equal(complete.status, 200);
    assert.equal((await complete.json()).onboarding_completed, 1);
    await f.request("/api/auth/login", "POST", undefined, "new");
    assert.equal((await (await f.request("/api/me", "GET", undefined, "new")).json()).onboarding_completed, 1);
    assert.equal((await (await f.request("/api/me")).json()).name, "Custom name");
  } finally { f.db.close(); }
});

test("offline guide completion persists independently and invalid splits do not enter the queue", async () => {
  const f = fixture();
  try {
    f.db.prepare("UPDATE users SET onboarding_completed = 0 WHERE id = 'user_alice'").run();
    let online = true;
    const transport = async (endpoint: string, options?: RequestInit) => {
      const response = await f.request(endpoint, options?.method || "GET", options?.body ? JSON.parse(String(options.body)) : undefined);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data;
    };
    const account = crypto.randomUUID();
    const client = new OfflineClient(account, transport, () => online, () => {});
    await client.refresh();
    online = false;
    const result = await client.request("/api/me/onboarding", { method: "POST" });
    assert.equal(result.onboarding_completed, 1);
    assert.equal(result.name, "Alice");
    await assert.rejects(() => client.request("/api/spendings", { method: "POST", body: JSON.stringify({
      batchId: "trip", amount: 10, name: "Invalid", paidById: ids[0], splitType: "percent",
      splitData: { includedMemberIds: ids, values: { [ids[0]]: 10 } },
    }) }), /100/);
    assert.equal((await readLocalData(account)).queue.length, 1);
    online = true;
    await client.sync();
    assert.equal((await (await f.request("/api/me")).json()).onboarding_completed, 1);
    assert.equal((await readLocalData(account)).queue.length, 0);
  } finally { f.db.close(); }
});

test("profile edits queued before the onboarding migration preserve the migrated completion flag", async () => {
  const f = fixture();
  try {
    const snapshot = await (await f.request("/api/offline/snapshot")).json();
    const base = { ...snapshot.resources.profile };
    delete base.onboarding_completed;
    const response = await f.request("/api/offline/sync", "POST", {
      id: "before_migration", resource: "profile", base, value: { ...base, name: "Offline edit" },
    });
    assert.equal(response.status, 200);
    const profile = await (await f.request("/api/me")).json();
    assert.equal(profile.name, "Offline edit");
    assert.equal(profile.onboarding_completed, 1);
  } finally { f.db.close(); }
});
