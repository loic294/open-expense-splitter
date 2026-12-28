import assert from "node:assert/strict";
import { test } from "node:test";
import website from "../website/worker";

test("marketing redirects HTTP and www to HTTPS apex while preserving paths and queries", async () => {
  for (const origin of [
    "http://openexpensesplitter.com",
    "http://www.openexpensesplitter.com",
    "https://www.openexpensesplitter.com",
  ]) {
    const response = await website.fetch(new Request(`${origin}/use-cases/travel/?from=search&tag=a%2Fb`), {
      ASSETS: {
        fetch: async () => { throw new Error("Noncanonical requests must redirect before serving assets"); },
        connect: () => { throw new Error("Unexpected socket connection"); },
      },
    });
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("Location"), "https://openexpensesplitter.com/use-cases/travel/?from=search&tag=a%2Fb");
  }
});

test("canonical and local requests preserve asset responses, including missing-page errors", async () => {
  for (const origin of ["https://openexpensesplitter.com", "http://127.0.0.1:4322", "http://localhost:4322"]) {
    for (const status of [200, 404]) {
      const request = new Request(`${origin}/features/`);
      const expected = new Response("asset response", { status });
      const response = await website.fetch(request, {
        ASSETS: {
          fetch: async (received: RequestInfo | URL) => {
            assert.equal(received, request);
            return expected;
          },
          connect: () => { throw new Error("Unexpected socket connection"); },
        },
      });
      assert.equal(response, expected);
    }
  }
});
