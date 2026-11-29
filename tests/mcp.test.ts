import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import Database from "better-sqlite3";
import { ApiClient } from "@auth0/auth0-api-js";
import { Hono } from "hono";
import { generateKeyPair, exportJWK, SignJWT, jwtVerify, decodeJwt } from "jose";
import { createApiApp } from "../server/src/app/createApiApp";
import { createSqliteD1Database } from "../server/src/platform/sql-adapter";
import { authContextFromClaims } from "../server/src/app/utils/accessToken";
import { createMcpRouter } from "../server/src/mcp/router";
import { readMcpConfig } from "../server/src/mcp/config";
import { balancesByCurrency } from "../server/src/app/utils/balances";
import { buildGroupExpenseSummary, normalizeTransaction } from "../client/src/utils/spending";
import type { Spending } from "../server/src/app/db/spendings";
import { onRequest as pagesRequest } from "../client/functions/_middleware";

async function fixture(serverUrl = "https://expenses.test/mcp", apiResponse?: unknown) {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  for (const name of readdirSync(new URL("../server/migrations/", import.meta.url)).sort()) {
    if (name === "0002_add_tags_to_spendings.sql") continue;
    db.exec(readFileSync(new URL(`../server/migrations/${name}`, import.meta.url), "utf8"));
  }
  db.exec(`
    INSERT INTO users (id, auth0_id, email, name) VALUES
      ('user_alice', 'alice', 'alice@example.test', 'Alice'),
      ('user_bob', 'bob', 'bob@example.test', 'Bob');
    INSERT INTO batches (id, owner_id, name, emoji, description) VALUES
      ('trip', 'user_alice', 'Trip', 'T', 'Original description'),
      ('private', 'user_bob', 'Private', 'P', '');
    INSERT INTO batch_members (id, batch_id, user_id) VALUES
      ('alice-trip', 'trip', 'user_alice'), ('bob-trip', 'trip', 'user_bob'),
      ('bob-private', 'private', 'user_bob');
    INSERT INTO user_contacts (id, user_id, contact_user_id) VALUES ('contact', 'user_alice', 'user_bob');
    INSERT INTO spendings (id, user_id, batch_id, name, description, amount, currency, date, paid_by_id, split_type)
      VALUES ('secret', 'user_bob', 'private', 'Private expense', 'Private expense', 100, 'USD', '2026-11-28', 'user_bob', 'equal');
  `);
  const keys = await generateKeyPair("RS256");
  const issuer = `https://tenant-${crypto.randomUUID()}.test/`;
  const config = readMcpConfig({
    AUTH0_DOMAIN: new URL(issuer).host,
    AUTH0_API_AUDIENCE: new URL("/api", serverUrl).href,
    MCP_SERVER_URL: serverUrl,
    MCP_AUTH0_CLIENT_ID: "mcp-client",
    MCP_AUTH0_CLIENT_SECRET: "test-only-secret",
    MCP_ALLOWED_ORIGINS: "https://chatgpt.com",
  })!;
  const sign = (sub = "alice", audience = config.serverUrl, scope = "expenses:read expenses:write", expiry = "5m") =>
    new SignJWT({ sub, scope }).setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime(expiry).sign(keys.privateKey);
  const exchanges: URLSearchParams[] = [];
  let failExchange = false;
  let exchangeError = "invalid_grant";
  let grantScope: string | undefined;
  const upstreamTokens: string[] = [];
  const api = createApiApp({
    db: createSqliteD1Database(db),
    verifyToken: async (token) => {
      try {
        const { payload } = await jwtVerify(token, keys.publicKey, {
          issuer, audience: [config.apiAudience, "spa-client"], algorithms: ["RS256"],
        });
        return authContextFromClaims(payload, config.apiAudience);
      } catch { return null; }
    },
    getAllowedCorsOrigins: () => ["https://app.test"],
    getFrontendBaseUrl: () => "https://app.test",
    appName: "test", healthMessage: "test", runtime: "test",
  });
  const auth0 = new ApiClient({
    domain: config.domain, audience: config.serverUrl,
    clientId: config.clientId, clientSecret: config.clientSecret,
    customFetch: async (input, init) => {
      const url = String(input);
      if (url.endsWith("/.well-known/openid-configuration")) {
        return Response.json({
          issuer, jwks_uri: `${issuer}.well-known/jwks.json`,
          authorization_endpoint: `${issuer}authorize`, token_endpoint: `${issuer}oauth/token`,
          response_types_supported: ["code"], subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"], token_endpoint_auth_methods_supported: ["client_secret_post"],
        });
      }
      if (url.endsWith("/.well-known/jwks.json")) {
        return Response.json({ keys: [{ ...await exportJWK(keys.publicKey), kid: "test", alg: "RS256", use: "sig" }] });
      }
      if (url.endsWith("/oauth/token")) {
        const params = new URLSearchParams(String(init?.body));
        exchanges.push(params);
        if (failExchange) return Response.json({
          error: exchangeError,
          error_description: `Private provider diagnostic: ${params.get("subject_token")}`,
        }, { status: 400, headers: { "X-Private-Diagnostic": "must-not-expose" } });
        const sub = decodeJwt(params.get("subject_token")!).sub!;
        const scope = grantScope ?? params.get("scope")!;
        return Response.json({
          access_token: await sign(sub, config.apiAudience, scope),
          token_type: "Bearer", expires_in: 300, scope,
          issued_token_type: "urn:ietf:params:oauth:token-type:access_token",
        });
      }
      throw new Error(`Unexpected Auth0 request: ${url}`);
    },
  });
  const router = createMcpRouter(config, async (request) => {
    upstreamTokens.push(request.headers.get("Authorization")!);
    return apiResponse === undefined ? api.fetch(request) : Response.json(apiResponse);
  }, auth0);
  const app = new Hono().route("/", router);
  const request = (method: string, token?: string, params?: unknown, headers: Record<string, string> = {}) =>
    app.request(config.serverUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }),
    });
  const call = async (name: string, args: Record<string, unknown>, token?: string) => {
    const response = await request("tools/call", token ?? await sign(), { name, arguments: args });
    return { response, message: await response.json() };
  };
  return {
    db, api, app, config, sign, request, call, exchanges, upstreamTokens,
    failExchange: (code = "invalid_grant") => { failExchange = true; exchangeError = code; },
    grantScope: (scope: string) => { grantScope = scope; },
  };
}

test("MCP advertises OAuth discovery, supports initialization, and rejects wrong, expired and machine tokens", async () => {
  const f = await fixture();
  try {
    const metadata = await f.app.request("https://expenses.test/.well-known/oauth-protected-resource/mcp");
    assert.equal(metadata.status, 200);
    assert.equal((await metadata.json()).resource, f.config.serverUrl);
    const missing = await f.request("tools/list");
    assert.equal(missing.status, 401);
    assert.match(missing.headers.get("WWW-Authenticate")!, /resource_metadata="https:\/\/expenses.test\/.well-known\/oauth-protected-resource\/mcp"/);
    for (const token of [
      await f.sign("alice", "spa-client"),
      await f.sign("alice", f.config.apiAudience),
      await f.sign("alice", f.config.serverUrl, "expenses:read", "-1m"),
      await f.sign("application@clients"),
    ]) assert.equal((await f.request("tools/list", token)).status, 401);
    const initialized = await f.request("initialize", await f.sign(), {
      protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1.0" },
    });
    assert.equal(initialized.status, 200);
    assert.equal((await initialized.json()).result.serverInfo.name, "open-expense-splitter");
    assert.equal(initialized.headers.get("Mcp-Session-Id"), null);
    assert.equal(f.exchanges.length, 0);
  } finally { f.db.close(); }
});

test("OAuth scopes govern tool discovery and writes; Origin and request-size checks precede execution", async () => {
  const f = await fixture();
  try {
    const readToken = await f.sign("alice", f.config.serverUrl, "expenses:read");
    const tools = await f.request("tools/list", readToken);
    assert.equal((await tools.json()).result.tools.some((tool: { name: string }) => tool.name === "create_expense"), false);
    const denied = await f.call("create_group", { name: "No" }, readToken);
    assert.equal(denied.response.status, 403);
    assert.match(denied.response.headers.get("WWW-Authenticate")!, /scope="expenses:write"/);
    assert.equal((await f.request("tools/list", readToken, undefined, { Origin: "https://evil.test" })).status, 403);
    const preflight = await f.app.request(f.config.serverUrl, {
      method: "OPTIONS", headers: { Origin: "https://chatgpt.com", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "MCP-Protocol-Version,Authorization" },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get("Access-Control-Allow-Headers")!, /MCP-Protocol-Version/);
    const oversized = await f.request("tools/call", readToken, { name: "list_groups", arguments: { text: "x".repeat(70000) } });
    assert.equal(oversized.status, 413);
    assert.equal(f.exchanges.length, 0);
  } finally { f.db.close(); }
});

test("MCP exchanges user tokens rather than passing them through and preserves identity and API ownership", async () => {
  const f = await fixture();
  try {
    const token = await f.sign();
    const groups = await f.call("list_groups", {}, token);
    assert.equal(groups.response.status, 200);
    assert.equal(groups.message.result.structuredContent.data.batches.length, 1);
    assert.equal(groups.message.result.structuredContent.data.batches[0].id, "trip");
    assert.equal(f.exchanges[0].get("grant_type"), "urn:ietf:params:oauth:grant-type:token-exchange");
    assert.equal(f.exchanges[0].get("audience"), f.config.apiAudience);
    assert.equal(f.exchanges[0].get("scope"), "expenses:read");
    assert.equal(f.exchanges[0].get("subject_token"), token);
    assert.notEqual(f.upstreamTokens[0], `Bearer ${token}`);
    const forbidden = await f.call("list_expenses", { groupId: "private" }, token);
    assert.equal(forbidden.message.result.isError, true);
    assert.equal(forbidden.message.result.structuredContent.status, 403);
    const hijack = await f.call("update_expense", { expenseId: "secret", name: "Hijacked" }, token);
    assert.equal(hijack.message.result.structuredContent.status, 403);
    assert.equal(f.db.prepare("SELECT name FROM spendings WHERE id='secret'").get().name, "Private expense");
  } finally { f.db.close(); }
});

test("write tools create and partially update groups and expenses without removing memberships or resetting fields", async () => {
  const f = await fixture();
  try {
    const updatedGroup = await f.call("update_group", { groupId: "trip", name: "Holiday" });
    assert.equal(updatedGroup.message.result.structuredContent.status, 200);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS count FROM batch_members WHERE batch_id='trip'").get().count, 2);
    assert.equal(f.db.prepare("SELECT description FROM batches WHERE id='trip'").get().description, "Original description");
    const createdGroup = await f.call("create_group", { name: "Dinner", memberIds: ["user_bob"] });
    assert.equal(createdGroup.message.result.structuredContent.status, 201);
    const created = await f.call("create_expense", {
      groupId: "trip", amount: 40, name: "Train", description: "Tickets", currency: "EUR",
      transactionDate: "2026-11-28", paidById: "user_bob", splitType: "equal",
    });
    assert.equal(created.message.result.structuredContent.status, 201);
    const id = created.message.result.structuredContent.data.id;
    const updated = await f.call("update_expense", { expenseId: id, name: "Return train" });
    assert.equal(updated.message.result.structuredContent.status, 200);
    const record = f.db.prepare("SELECT * FROM spendings WHERE id=?").get(id);
    assert.equal(record.name, "Return train");
    assert.equal(record.amount, 40);
    assert.equal(record.currency, "EUR");
    assert.equal(record.paid_by_id, "user_bob");
    assert.equal(record.details, "Tickets");
    assert.equal(record.date, "2026-11-28");
    const invalid = await f.call("update_expense", { expenseId: id, paidById: "user_outsider" });
    assert.equal(invalid.message.result.structuredContent.status, 400);
    const badSplit = await f.call("update_expense", {
      expenseId: id, splitType: "percent", splitData: { includedMemberIds: ["user_alice"], values: { user_alice: 50 } },
    });
    assert.equal(badSplit.message.result.structuredContent.status, 400);
    const notOwner = await f.call("update_group", { groupId: "trip", name: "No" }, await f.sign("bob"));
    assert.equal(notOwner.message.result.structuredContent.status, 403);
  } finally { f.db.close(); }
});

test("MCP and delegated API responses omit profile photos without losing groups or web avatars", async () => {
  const f = await fixture();
  try {
    const picture = `data:image/png;base64,${"A".repeat(512000)}`;
    f.db.prepare("UPDATE users SET picture = ?").run(picture);
    f.db.exec(`
      INSERT INTO batches (id, owner_id, name) VALUES ('second', 'user_alice', 'Second trip');
      INSERT INTO batch_members (id, batch_id, user_id) VALUES
        ('alice-second', 'second', 'user_alice'), ('bob-second', 'second', 'user_bob');
    `);
    const apiToken = await f.sign("alice", f.config.apiAudience);
    for (const path of ["/api/me", "/api/contacts", "/api/groups"]) {
      const response = await f.api.request(`https://expenses.test${path}`, {
        headers: { Authorization: `Bearer ${apiToken}`, Origin: "https://app.test", "X-Request-ID": "photo-test" },
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("X-Request-ID"), "photo-test");
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://app.test");
      const text = await response.text();
      assert.ok(!text.includes('"picture":'), "Delegated API responses must omit the picture field");
      assert.ok(Buffer.byteLength(text) < 10000, `${path} must not contain embedded image data`);
    }
    for (const name of ["get_profile", "list_contacts", "list_groups", "create_group"]) {
      const result = await f.call(name, name === "create_group" ? { name: "New trip", memberIds: ["user_bob"] } : {});
      const output = result.message.result;
      assert.equal(output.structuredContent.status, name === "create_group" ? 201 : 200);
      assert.ok(!JSON.stringify(output).includes('"picture":'));
      assert.ok(Buffer.byteLength(JSON.stringify(output)) < 10000);
      assert.deepEqual(JSON.parse(output.content[0].text), output.structuredContent);
      if (name === "list_groups") {
        assert.deepEqual(new Set(output.structuredContent.data.batches.map((group: { id: string }) => group.id)),
          new Set(["trip", "second"]));
        for (const group of output.structuredContent.data.batches) {
          assert.deepEqual(new Set(group.members.map((member: { id: string }) => member.id)),
            new Set(["user_alice", "user_bob"]));
        }
      }
    }
    const webToken = await f.sign("alice", "spa-client");
    const webGroups = await f.api.request("https://expenses.test/api/groups", {
      headers: { Authorization: `Bearer ${webToken}` },
    });
    assert.equal(webGroups.status, 200);
    const webData = await webGroups.json();
    assert.equal(webData.batches[0].members[0].picture, picture);
    assert.equal(f.db.prepare("SELECT picture FROM users WHERE id = 'user_alice'").get().picture, picture);
  } finally { f.db.close(); }
});

test("MCP also omits nested pictures from downstream APIs without response filtering", async () => {
  const f = await fixture(undefined, {
    users: [{ id: "user_alice", picture: "data:image/png;base64,AAAA" }],
    nested: { picture: "https://images.example.test/avatar.png", name: "Keep this" },
    picture: null, label: "picture is ordinary text",
  });
  try {
    const { message } = await f.call("get_profile", {});
    assert.deepEqual(message.result.structuredContent.data, {
      users: [{ id: "user_alice" }], nested: { name: "Keep this" }, label: "picture is ordinary text",
    });
    assert.deepEqual(JSON.parse(message.result.content[0].text), message.result.structuredContent);
  } finally { f.db.close(); }
});

test("OBO failures expose safe diagnostic codes and request IDs without tokens or fallback API calls", async (t) => {
  const logs: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => { logs.push(args); });
  for (const failure of ["exchange", "scope", "unsafe-code"]) {
    const f = await fixture();
    try {
      if (failure === "exchange") f.failExchange();
      else if (failure === "unsafe-code") f.failExchange("must-not-expose-provider-value");
      else f.grantScope("");
      const token = await f.sign();
      const result = await f.call("list_groups", {}, token);
      assert.equal(result.message.result.isError, true);
      const error = result.message.result.structuredContent.error;
      assert.equal(error.requestId, result.response.headers.get("X-Request-ID"));
      assert.equal(error.phase, failure === "scope" ? "OBO scope verification" : "OBO exchange");
      if (failure === "exchange") {
        assert.equal(error.oauthError, "invalid_grant");
        assert.equal(error.httpStatus, 400);
        assert.match(result.message.result.content[0].text, /invalid_grant/);
      } else if (failure === "unsafe-code") {
        assert.equal(error.oauthError, undefined);
      }
      const diagnostics = JSON.stringify({ message: result.message, logs });
      assert.equal(diagnostics.includes(token), false);
      assert.equal(diagnostics.includes("Private provider diagnostic"), false);
      assert.equal(diagnostics.includes("must-not-expose"), false);
      assert.equal(f.upstreamTokens.length, 0);
    } finally { f.db.close(); }
  }
});

test("delegated API tokens cannot access unexposed routes or bypass scopes, while SPA behavior is preserved", async () => {
  const f = await fixture();
  try {
    const read = await f.sign("alice", f.config.apiAudience, "expenses:read");
    const request = (path: string, token: string, method = "GET", body?: unknown) => f.api.request(path, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    assert.equal((await request("/api/users", read)).status, 403);
    assert.equal((await request("/api/groups", read, "POST", { name: "No" })).status, 403);
    assert.equal((await request("/api/groups/trip", read, "DELETE")).status, 403);
    assert.equal((await request("/api/groups", await f.sign())).status, 401);
    const spa = await f.sign("alice", "spa-client", "");
    assert.equal((await request("/api/users", spa)).status, 200);
    const write = await f.sign("alice", f.config.apiAudience, "expenses:write");
    const denied = await request("/api/spendings/secret", write, "PATCH", { batchId: "trip", name: "Stolen" });
    assert.equal(denied.status, 403);
  } finally { f.db.close(); }
});

test("pagination and balances include expenses beyond the first 200, with currencies kept separate", async () => {
  const f = await fixture();
  try {
    const insert = f.db.prepare(`INSERT INTO spendings (id,user_id,batch_id,name,description,amount,currency,date,paid_by_id,split_type)
      VALUES (?, 'user_alice','trip','Ticket','Ticket',2,?,'2026-11-28','user_alice','equal')`);
    for (let i = 0; i < 201; i++) insert.run(`expense_${i}`, i === 200 ? "CAD" : "USD");
    const first = await f.call("list_expenses", { groupId: "trip", limit: 200 });
    assert.equal(first.message.result.structuredContent.data.spendings.length, 200);
    assert.equal(first.message.result.structuredContent.data.nextOffset, 200);
    const second = await f.call("list_expenses", { groupId: "trip", offset: 200 });
    assert.equal(second.message.result.structuredContent.data.spendings.length, 1);
    assert.equal(second.message.result.structuredContent.data.nextOffset, null);
    const result = (await f.call("get_balances", { groupId: "trip" })).message.result.structuredContent.data;
    assert.equal(result.expenseCount, 201);
    assert.deepEqual(result.currencies.map((item: { currency: string; totalExpenses: number }) => [item.currency, item.totalExpenses]), [["CAD", 2], ["USD", 400]]);
  } finally { f.db.close(); }
});

test("server balances match existing split and reimbursement rules", () => {
  const members = ["alice", "bob"].map((id) => ({ id, email: "", name: id, picture: null }));
  const expenses: Spending[] = [
    { id: "equal", batch_id: "trip", name: "Equal", details: null, amount: 60, currency: "USD", transaction_date: "2026-11-28", category: null, tags: null, paid_by_id: "alice", split_type: "equal", split_data: null },
    { id: "weighted", batch_id: "trip", name: "Weighted", details: null, amount: 40, currency: "USD", transaction_date: "2026-11-28", category: null, tags: null, paid_by_id: "bob", split_type: "percent", split_data: { includedMemberIds: ["alice", "bob"], values: { alice: 25, bob: 75 } } },
    { id: "repayment", batch_id: "trip", name: "Repayment", details: null, amount: -10, currency: "USD", transaction_date: "2026-11-28", category: null, tags: null, paid_by_id: "bob", split_type: "percent", split_data: { includedMemberIds: ["alice", "bob"], values: { alice: 0, bob: 100 } } },
  ];
  const group = { id: "trip", name: "Trip", emoji: "", description: null, owner_id: "alice", canEdit: true, members };
  const transactions = expenses.map((expense) => normalizeTransaction(expense, group));
  const expected = buildGroupExpenseSummary(members, transactions, (transaction) => transaction.amount);
  const actual = balancesByCurrency(members.map((member) => member.id), expenses)[0];
  assert.deepEqual(actual.balances, expected.balances);
  assert.equal(actual.totalExpenses, expected.totalExpenses);
  assert.deepEqual(actual.balances, [
    { memberId: "alice", paid: 60, owed: 50, net: 10 },
    { memberId: "bob", paid: 50, owed: 60, net: -10 },
  ]);
  assert.deepEqual(actual.settlements, [{ fromMemberId: "bob", toMemberId: "alice", amount: 10 }]);
});

test("app composition serves public OAuth discovery and keeps MCP and SPA CORS/auth separate", async () => {
  const f = await fixture("https://expenses.test/api/mcp");
  try {
    let webVerifications = 0;
    const app = createApiApp({
      db: createSqliteD1Database(f.db),
      verifyToken: async () => {
        webVerifications++;
        return { sub: "alice", userId: "alice", email: "" };
      },
      getAllowedCorsOrigins: () => ["https://app.test"],
      getFrontendBaseUrl: () => "https://app.test",
      appName: "test", healthMessage: "test", runtime: "test", mcp: f.config,
    });
    assert.equal((await app.request("https://expenses.test/.well-known/oauth-protected-resource/api/mcp")).status, 200);
    const unauthenticated = await app.request(f.config.serverUrl);
    assert.equal(unauthenticated.status, 401);
    assert.equal(webVerifications, 0);
    const me = await app.request("https://expenses.test/api/me", {
      headers: { Origin: "https://app.test", Authorization: "Bearer web-session" },
    });
    assert.equal(me.status, 200);
    assert.equal(me.headers.get("Access-Control-Allow-Origin"), "https://app.test");
    assert.equal(webVerifications, 1);
    const mcp = await app.request(f.config.serverUrl, { headers: { Origin: "https://chatgpt.com" } });
    assert.equal(mcp.status, 401);
    assert.equal(mcp.headers.get("Access-Control-Allow-Origin"), "https://chatgpt.com");
    assert.match(mcp.headers.get("Access-Control-Expose-Headers")!, /WWW-Authenticate/);
  } finally { f.db.close(); }
});

test("same-origin Pages service binding preserves MCP discovery, token verification and OBO calls", async () => {
  const f = await fixture("https://open-expense-splitter.loicba.me/api/mcp");
  try {
    const forward = (request: Request) => pagesRequest({
      request, env: { BACKEND_API: { fetch: (incoming) => Promise.resolve(f.app.fetch(incoming)) } },
      next: async () => { throw new Error("MCP must not return the frontend"); },
    });
    const unauthenticated = await forward(new Request(f.config.serverUrl));
    assert.equal(unauthenticated.status, 401);
    const metadataUrl = unauthenticated.headers.get("WWW-Authenticate")!.match(/resource_metadata="([^"]+)"/)![1];
    assert.equal(metadataUrl, "https://open-expense-splitter.loicba.me/.well-known/oauth-protected-resource/api/mcp");
    const metadata = await forward(new Request(metadataUrl));
    assert.equal((await metadata.json()).resource, f.config.serverUrl);
    const response = await forward(new Request(f.config.serverUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await f.sign()}`, "Content-Type": "application/json",
        Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_groups", arguments: {} } }),
    }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).result.structuredContent.data.batches[0].id, "trip");
    assert.equal(f.exchanges[0].get("audience"), f.config.apiAudience);
    const oversized = await f.request("tools/call", await f.sign(), { name: "list_groups", arguments: { text: "x".repeat(70000) } });
    assert.equal(oversized.status, 413);
  } finally { f.db.close(); }
});
