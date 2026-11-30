import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import Database from "better-sqlite3";
import { Hono } from "hono";
import { createContactsRouter } from "../server/src/app/routes/contacts";
import { createPlatformInvitesRouter } from "../server/src/app/routes/platformInvites";
import { syncBatchMembers } from "../server/src/app/db/members";
import { createSqliteD1Database } from "../server/src/platform/sql-adapter";
import type { HonoCtx } from "../server/src/app/types";

function fixture() {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  for (const name of readdirSync(new URL("../server/migrations/", import.meta.url)).sort()) {
    if (name === "0002_add_tags_to_spendings.sql") continue;
    sqlite.exec(readFileSync(new URL(`../server/migrations/${name}`, import.meta.url), "utf8"));
  }
  sqlite.exec(`
    INSERT INTO users (id, auth0_id, email) VALUES
      ('user_owner', 'owner', 'owner@example.test'),
      ('user_other', 'other', 'other@example.test'),
      ('user_guest', 'guest', 'guest@example.test');
    INSERT INTO batches (id, owner_id, name) VALUES
      ('one', 'user_owner', 'One'), ('two', 'user_owner', 'Two'),
      ('foreign', 'user_other', 'Foreign');
    INSERT INTO batch_members (id, batch_id, user_id) VALUES
      ('owner-one', 'one', 'user_owner'), ('owner-two', 'two', 'user_owner'),
      ('other-foreign', 'foreign', 'user_other'), ('owner-foreign', 'foreign', 'user_owner');
    INSERT INTO batch_temporary_members (id, batch_id, name, email, created_by_user_id) VALUES
      ('temp-one', 'one', 'Guest', 'guest@example.test', 'user_owner'),
      ('temp-duplicate', 'one', 'Guest again', ' GUEST@EXAMPLE.TEST ', 'user_owner'),
      ('temp-two', 'two', 'Guest', 'guest@example.test', 'user_owner'),
      ('temp-foreign', 'foreign', 'Guest', 'guest@example.test', 'user_other'),
      ('unrelated', 'one', 'Other person', 'someone@example.test', 'user_owner');
    INSERT INTO spendings (id, user_id, batch_id, description, amount, paid_by_id, split_type, split_data) VALUES
      ('expense', 'user_owner', 'one', 'Dinner', 60, 'temp-one', 'amount',
        '{"includedMemberIds":["temp-one","temp-duplicate","user_guest"],"values":{"temp-one":10,"temp-duplicate":20,"user_guest":5}}'),
      ('second', 'user_owner', 'two', 'Tickets', 20, 'temp-two', 'equal',
        '{"includedMemberIds":["user_owner","temp-two"],"values":{}}'),
      ('private', 'user_other', 'foreign', 'Private', 100, 'temp-foreign', 'equal',
        '{"includedMemberIds":["temp-foreign"],"values":{}}');
  `);
  const db = createSqliteD1Database(sqlite);
  const app = new Hono<HonoCtx>();
  app.use("*", async (c, next) => {
    const sub = c.req.header("x-test-user") || "owner";
    c.set("auth", { sub, userId: `user_${sub}`, email: `${sub}@example.test` });
    await next();
  });
  const deps = { db, frontendBaseUrl: "https://app.test" };
  app.route("/", createContactsRouter(deps));
  app.route("/", createPlatformInvitesRouter(deps));
  const createInvite = async (body: Record<string, unknown>, user = "owner") =>
    app.request("/api/contacts/invites", {
      method: "POST", headers: { "Content-Type": "application/json", "x-test-user": user },
      body: JSON.stringify(body),
    });
  const accept = (token: string, user = "guest") =>
    app.request(`/api/platform-invites/${token}/accept`, {
      method: "POST", headers: { "x-test-user": user },
    });
  return { sqlite, db, createInvite, accept };
}

test("accepting an invite replaces all email matches only in inviter-owned groups, including split shares", async () => {
  const f = fixture();
  try {
    const response = await f.createInvite({ temporaryMemberId: "temp-one", email: "spoofed@example.test" });
    assert.equal(response.status, 201);
    const invite = await response.json();
    assert.equal(invite.email, "guest@example.test", "The saved member determines the email lock");
    const accepted = await f.accept(invite.token);
    assert.equal(accepted.status, 200);
    assert.deepEqual((await accepted.json()).joinedGroupIds.sort(), ["one", "two"]);
    assert.deepEqual(f.sqlite.prepare("SELECT batch_id FROM batch_members WHERE user_id = 'user_guest' ORDER BY batch_id").all(),
      [{ batch_id: "one" }, { batch_id: "two" }]);
    assert.deepEqual(f.sqlite.prepare("SELECT id FROM batch_temporary_members ORDER BY id").all(),
      [{ id: "temp-foreign" }, { id: "unrelated" }]);
    const expense = f.sqlite.prepare("SELECT paid_by_id, split_data FROM spendings WHERE id = 'expense'").get() as {
      paid_by_id: string; split_data: string;
    };
    assert.equal(expense.paid_by_id, "user_guest");
    assert.deepEqual(JSON.parse(expense.split_data), {
      includedMemberIds: ["user_guest"], values: { user_guest: 35 },
    });
    assert.deepEqual(f.sqlite.prepare("SELECT paid_by_id, split_data FROM spendings WHERE id = 'private'").get(), {
      paid_by_id: "temp-foreign", split_data: '{"includedMemberIds":["temp-foreign"],"values":{}}',
    });
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) FROM user_contacts").pluck().get(), 2);
    assert.equal((await f.accept(invite.token)).status, 409);
  } finally {
    f.sqlite.close();
  }
});

test("email-less member invites replace only the linked member and survive re-saving group settings", async () => {
  const f = fixture();
  try {
    f.sqlite.exec("UPDATE batch_temporary_members SET email = NULL WHERE id IN ('temp-one', 'temp-two')");
    const invite = await (await f.createInvite({ temporaryMemberId: "temp-one" })).json();
    await syncBatchMembers(f.db, "one", ["user_owner"], [
      { id: "temp-one", name: "Guest", email: null },
      { id: "temp-duplicate", name: "Guest again", email: "guest@example.test" },
      { id: "unrelated", name: "Other person", email: "someone@example.test" },
    ], "user_owner");
    assert.equal((await f.accept(invite.token)).status, 200);
    assert.deepEqual(f.sqlite.prepare("SELECT batch_id FROM batch_members WHERE user_id = 'user_guest'").all(), [{ batch_id: "one" }]);
    assert.deepEqual(f.sqlite.prepare("SELECT id FROM batch_temporary_members ORDER BY id").all(), [
      { id: "temp-duplicate" }, { id: "temp-foreign" }, { id: "temp-two" }, { id: "unrelated" },
    ]);
    const expense = f.sqlite.prepare("SELECT split_data FROM spendings WHERE id = 'expense'").get() as { split_data: string };
    assert.deepEqual(JSON.parse(expense.split_data).includedMemberIds, ["user_guest", "temp-duplicate"]);
  } finally {
    f.sqlite.close();
  }
});

test("profile invitations also replace matching email members within the inviter's groups", async () => {
  const f = fixture();
  try {
    const invite = await (await f.createInvite({})).json();
    assert.equal(invite.email, null);
    assert.equal((await f.accept(invite.token)).status, 200);
    assert.deepEqual(f.sqlite.prepare("SELECT batch_id FROM batch_members WHERE user_id = 'user_guest' ORDER BY batch_id").all(),
      [{ batch_id: "one" }, { batch_id: "two" }]);
  } finally {
    f.sqlite.close();
  }
});

test("foreign member targets, invalid identifiers, self-acceptance and wrong email are rejected", async () => {
  const f = fixture();
  try {
    assert.equal((await f.createInvite({ temporaryMemberId: "temp-foreign" })).status, 404);
    assert.equal((await f.createInvite({ temporaryMemberId: "temp-one" }, "other")).status, 404);
    assert.equal((await f.createInvite({ temporaryMemberId: "" })).status, 400);
    const invite = await (await f.createInvite({ temporaryMemberId: "temp-one" })).json();
    assert.equal((await f.accept(invite.token, "owner")).status, 400);
    assert.equal((await f.accept(invite.token, "other")).status, 403);
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) FROM user_contacts").pluck().get(), 0);
    assert.equal(f.sqlite.prepare("SELECT status FROM platform_invites").pluck().get(), "pending");
  } finally {
    f.sqlite.close();
  }
});

test("failed replacement rolls back invitation acceptance, contacts and all membership changes", async () => {
  const f = fixture();
  try {
    const invite = await (await f.createInvite({ temporaryMemberId: "temp-one" })).json();
    f.sqlite.exec(`CREATE TRIGGER fail_replacement BEFORE UPDATE OF paid_by_id ON spendings
      BEGIN SELECT RAISE(ABORT, 'Replacement failed'); END;`);
    assert.equal((await f.accept(invite.token)).status, 500);
    assert.equal(f.sqlite.prepare("SELECT status FROM platform_invites").pluck().get(), "pending");
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) FROM user_contacts").pluck().get(), 0);
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) FROM batch_members WHERE user_id = 'user_guest'").pluck().get(), 0);
    assert.equal(f.sqlite.prepare("SELECT COUNT(*) FROM batch_temporary_members").pluck().get(), 5);
    f.sqlite.exec("DROP TRIGGER fail_replacement");
    assert.equal((await f.accept(invite.token)).status, 200);
  } finally {
    f.sqlite.close();
  }
});
