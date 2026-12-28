import assert from "node:assert/strict";
import { test } from "node:test";
import { onRequest } from "../client/functions/_middleware";

test("the retired website permanently redirects every page to the promotional homepage without leaking paths or queries", async () => {
  for (const protocol of ["https:", "http:"]) {
    for (const path of [
      "/", "/home", "/login", "/groups/private-id?invite=private-token",
      "/docs/help/splitting.html?q=shares", "/assets/index.js", "/sw.js",
      "/apiary", "/.well-known/other",
    ]) {
      const response = await onRequest({
        request: new Request(`${protocol}//open-expense-splitter.loicba.me${path}`),
        env: {
          DOCS_ORIGIN: "https://docs.openexpensesplitter.com",
          BACKEND_API: { fetch: async () => { throw new Error("Retired pages must not reach the API"); } },
        },
        next: async () => { throw new Error("Retired pages must not serve the app"); },
      });
      assert.equal(response.status, 301);
      assert.equal(response.headers.get("Location"), "https://openexpensesplitter.com/");
    }
  }
});

test("Pages forwards API bodies, authorization and the public URL without changing OAuth responses", async () => {
  const request = new Request("https://open-expense-splitter.loicba.me/api/mcp", {
    method: "POST",
    headers: { Authorization: "Bearer test-user-token", "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "initialize" }),
  });
  const expected = Response.json({ error: "OAuth access token required" }, {
    status: 401, headers: { "WWW-Authenticate": "Bearer resource_metadata=https://example.test/metadata" },
  });
  const response = await onRequest({
    request,
    env: { BACKEND_API: { fetch: async (received) => {
      assert.equal(received, request);
      assert.equal(received.url, "https://open-expense-splitter.loicba.me/api/mcp");
      assert.equal(received.headers.get("Authorization"), "Bearer test-user-token");
      assert.equal((await received.json()).method, "initialize");
      return expected;
    } } },
    next: async () => { throw new Error("API request must not reach the SPA"); },
  });
  assert.equal(response, expected);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("WWW-Authenticate")!, /resource_metadata/);
});

test("Pages forwards API roots and all OAuth discovery paths but leaves frontend routes alone", async () => {
  for (const path of [
    "/api", "/api/health", "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/api/mcp",
  ]) {
    const response = await onRequest({
      request: new Request(`https://open-expense-splitter.loicba.me${path}`),
      env: { BACKEND_API: { fetch: async (request) => Response.json({ path: new URL(request.url).pathname }) } },
      next: async () => { throw new Error("Expected the API service"); },
    });
    assert.equal((await response.json()).path, path);
  }
  for (const host of ["app.openexpensesplitter.com", "open-expense-splitter.pages.dev", "localhost"]) {
    const frontend = new Response("frontend");
    const response = await onRequest({
      request: new Request(`https://${host}/groups`),
      env: { BACKEND_API: { fetch: async () => { throw new Error("Frontend must remain static"); } } },
      next: async () => frontend,
    });
    assert.equal(response, frontend);
  }
});

test("Pages returns an explicit JSON service error when the API binding is missing", async () => {
  const response = await onRequest({
    request: new Request("https://app.test/api/health"), env: {},
    next: async () => { throw new Error("Missing bindings must not return the SPA"); },
  });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "API service unavailable" });
});

test("legacy documentation redirects only when its new origin is configured, preserving page and query", async () => {
  for (const [path, destination] of [
    ["/docs", "/"],
    ["/docs/", "/"],
    ["/docs/help/splitting.html?q=shares", "/help/splitting.html?q=shares"],
    ["/docs//attacker.test/path", "//attacker.test/path"],
  ]) {
    const response = await onRequest({
      request: new Request(`https://app.openexpensesplitter.com${path}`),
      env: { DOCS_ORIGIN: "https://docs.openexpensesplitter.com" },
      next: async () => { throw new Error("Expected documentation redirect"); },
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("Location"), `https://docs.openexpensesplitter.com${destination}`);
  }
  for (const path of ["/docs/help/splitting.html", "/docstuff", "/groups/1"]) {
    const frontend = new Response("static");
    const response = await onRequest({
      request: new Request(`https://app.test${path}`), env: {},
      next: async () => frontend,
    });
    assert.equal(response, frontend);
  }
});
