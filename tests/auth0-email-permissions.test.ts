import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const code = readFileSync("server/auth0/email-expense-permissions.cjs", "utf8");

function fixture(options: { strategy?: string; provisioned?: boolean; tokenStatus?: number;
  assignmentStatus?: number; cached?: boolean } = {}) {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const logs: string[] = [];
  const metadata: unknown[][] = [];
  const denied: string[] = [];
  const removed: string[] = [];
  const cached: unknown[][] = [];
  const exports: { onExecutePostLogin?: (event: unknown, api: unknown) => Promise<void> } = {};
  runInNewContext(code, {
    exports, URL, AbortSignal,
    console: { warn: (message: string) => logs.push(message), error: (message: string) => logs.push(message) },
    fetch: async (url: string, init: { body: string }) => {
      requests.push({ url, body: JSON.parse(init.body) });
      const status = url.endsWith("/oauth/token") ? options.tokenStatus ?? 200 : options.assignmentStatus ?? 204;
      return { ok: status < 300, status,
        json: async () => ({ access_token: "PRIVATE_TOKEN", token_type: "Bearer", expires_in: 3600,
          error_description: "PRIVATE_PROVIDER_DETAILS" }) };
    },
  });
  const event = {
    connection: { strategy: options.strategy ?? "email" },
    user: { user_id: "email|test/user", app_metadata: options.provisioned ? { expense_permissions_version: 1 } : {} },
    secrets: {
      MANAGEMENT_DOMAIN: "tenant.test", MANAGEMENT_CLIENT_ID: "provisioning-app",
      MANAGEMENT_CLIENT_SECRET: "PRIVATE_SECRET",
      MCP_AUDIENCE: "https://expenses.test/api/mcp", API_AUDIENCE: "https://expenses.test/api",
    },
  };
  const api = {
    cache: {
      get: () => options.cached ? { value: "PRIVATE_CACHED_TOKEN" } : undefined,
      set: (...args: unknown[]) => { cached.push(args); return { type: "success" }; },
      delete: (key: string) => removed.push(key),
    },
    user: { setAppMetadata: (...args: unknown[]) => metadata.push(args) },
    access: { deny: (reason: string) => denied.push(reason) },
  };
  return { run: () => exports.onExecutePostLogin!(event, api),
    requests, logs, metadata, denied, removed, cached };
}

test("first email-code login persists only the four expense permissions before marking completion", async () => {
  const f = fixture();
  await f.run();
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[0].body.scope, "update:users");
  assert.equal(f.requests[1].url, "https://tenant.test/api/v2/users/email%7Ctest%2Fuser/permissions");
  assert.deepEqual(f.requests[1].body.permissions, [
    { resource_server_identifier: "https://expenses.test/api/mcp", permission_name: "expenses:read" },
    { resource_server_identifier: "https://expenses.test/api/mcp", permission_name: "expenses:write" },
    { resource_server_identifier: "https://expenses.test/api", permission_name: "expenses:read" },
    { resource_server_identifier: "https://expenses.test/api", permission_name: "expenses:write" },
  ]);
  assert.deepEqual(f.metadata, [["expense_permissions_version", 1]]);
  assert.deepEqual(f.denied, []);
});

test("other login connections and completed accounts are not modified", async () => {
  for (const options of [{ strategy: "auth0" }, { strategy: "google-oauth2" }, { provisioned: true }]) {
    const f = fixture(options);
    await f.run();
    assert.deepEqual(f.requests, []);
    assert.deepEqual(f.metadata, []);
  }
});

test("provisioning uses a cached OAuth token without minting another", async () => {
  const f = fixture({ cached: true });
  await f.run();
  assert.equal(f.requests.length, 1);
  assert.ok(f.requests[0].url.endsWith("/permissions"));
});

test("token and assignment failures deny login without marking completion or leaking secrets", async () => {
  for (const options of [{ tokenStatus: 403 }, { assignmentStatus: 429 }, { assignmentStatus: 401, cached: true }]) {
    const f = fixture(options);
    await f.run();
    assert.equal(f.denied.length, 1);
    assert.deepEqual(f.metadata, []);
    assert.ok(!f.logs.join(" ").includes("PRIVATE"));
    if (options.assignmentStatus === 401) assert.deepEqual(f.removed, ["expense-management-provisioning-app"]);
  }
});
