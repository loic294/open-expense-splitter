import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ApiAppOptions, HonoCtx } from "./types";
import { createId } from "./utils/id";
import { createAuthRouter } from "./routes/auth";
import { createContactsRouter } from "./routes/contacts";
import { createPlatformInvitesRouter } from "./routes/platformInvites";
import { createSpendingsRouter } from "./routes/spendings";
import { createCsvMappingPresetsRouter } from "./routes/csvMappingPresets";
import { createGroupsRouter } from "./routes/groups";
import { createGroupInvitesRouter } from "./routes/groupInvites";
import { createExchangeRatesRouter } from "./routes/exchangeRates";
import { createCategoryTagEmojisRouter } from "./routes/categoryTagEmojis";
import { createOfflineRouter } from "./routes/offline";
import { createMcpRouter } from "../mcp/router";
import { delegatedRouteScope } from "./utils/accessToken";
import { withoutProfilePictures } from "./utils/profilePictures";

// ---------------------------------------------------------------------------
// App factory
// ---------------------------------------------------------------------------

export function createApiApp(options: ApiAppOptions) {
  const {
    db,
    verifyToken,
    getAllowedCorsOrigins,
    getFrontendBaseUrl,
    appName,
    healthMessage,
    runtime,
  } = options;
  const frontendBaseUrl = getFrontendBaseUrl().replace(/\/$/, "");
  const deps = { db, frontendBaseUrl };
  const app = new Hono<HonoCtx>();
  const mcpPath = options.mcp ? new URL(options.mcp.serverUrl).pathname : undefined;

  const apiCors = cors({
      origin: getAllowedCorsOrigins(),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-Request-ID"],
      credentials: true,
    });
  app.use("*", (c, next) => {
    if (options.mcp && (c.req.path === mcpPath || c.req.path.startsWith("/.well-known/oauth-protected-resource"))) return next();
    return apiCors(c, next);
  });

  app.use("*", async (c, next) => {
    const start = Date.now();
    const reqId = c.req.header("x-request-id") || createId();
    c.set("requestId", reqId);
    c.header("X-Request-ID", reqId);
    console.debug(`[api:${reqId}] -> ${c.req.method} ${c.req.path}`);
    await next();
    console.debug(
      `[api:${reqId}] <- ${c.req.method} ${c.req.path} ${c.res.status} (${Date.now() - start}ms)`,
    );
  });

  if (options.mcp) {
    app.route("/", createMcpRouter(options.mcp, (request) => Promise.resolve(app.fetch(request))));
  }

  app.use("*", async (c, next) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader) {
      c.set("auth", null);
      return next();
    }

    if (!authHeader.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.replace("Bearer ", "");
    const auth = await verifyToken(token);
    if (!auth) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    c.set("auth", auth);
    if (auth.apiScopes !== undefined) {
      const scope = delegatedRouteScope(c.req.method, c.req.path);
      if (!scope || !auth.apiScopes.includes(scope)) {
        console.warn("[auth] delegated API permission denied for %s %s", c.req.method, c.req.path);
        c.header("WWW-Authenticate", `Bearer error="insufficient_scope"${scope ? `, scope="${scope}"` : ""}`);
        return c.json({ error: "Forbidden" }, 403);
      }
    }
    await next();
    if (auth.apiScopes !== undefined && c.res.body !== null &&
        c.res.headers.get("Content-Type")?.startsWith("application/json")) {
      const headers = new Headers(c.res.headers);
      headers.delete("Content-Length");
      c.res = new Response(JSON.stringify(withoutProfilePictures(await c.res.json())), {
        status: c.res.status, statusText: c.res.statusText, headers,
      });
    }
  });

  app.get("/", (c) =>
    c.json({
      name: appName,
      version: "1.0.0",
      runtime,
      endpoints: {
        health: "/api/health",
        spendings: "/api/spendings",
        groups: "/api/groups",
      },
    }),
  );

  app.get("/api/health", (c) =>
    c.json({ status: "ok", message: healthMessage }),
  );

  app.route("/", createAuthRouter(deps));
  app.route("/", createContactsRouter(deps));
  app.route("/", createPlatformInvitesRouter(deps));
  app.route("/", createSpendingsRouter(deps));
  app.route("/", createCsvMappingPresetsRouter(deps));
  app.route("/", createGroupsRouter(deps));
  app.route("/", createGroupInvitesRouter(deps));
  app.route("/", createExchangeRatesRouter(deps));
  app.route("/", createCategoryTagEmojisRouter(deps));
  app.route("/", createOfflineRouter(deps));

  app.notFound((c) => c.json({ error: "Not Found" }, 404));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "Internal Server Error" }, 500);
  });

  return app;
}
