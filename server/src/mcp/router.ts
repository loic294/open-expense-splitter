import { ApiClient, TokenExchangeError } from "@auth0/auth0-api-js";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpConfig } from "./config";
import { createToolsServer, MCP_TOOL_SCOPES } from "./tools";
import type { HonoCtx } from "../app/types";
import { withoutProfilePictures } from "../app/utils/profilePictures";

const OAUTH_ERROR_CODES = new Set([
  "invalid_request", "invalid_client", "invalid_grant", "invalid_scope", "invalid_target",
  "unauthorized_client", "unsupported_grant_type", "access_denied", "consent_required",
  "login_required", "interaction_required", "server_error", "temporarily_unavailable",
]);

export function createMcpRouter(
  config: McpConfig,
  apiFetch: (request: Request) => Promise<Response>,
  auth0 = new ApiClient({
    domain: config.domain, audience: config.serverUrl,
    clientId: config.clientId, clientSecret: config.clientSecret,
    algorithms: ["RS256"], dpop: { mode: "disabled" },
    customFetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }),
  }),
) {
  const router = new Hono<HonoCtx>();
  const resourceUrl = new URL(config.serverUrl);
  const mcpPath = resourceUrl.pathname;
  const metadataPath = `/.well-known/oauth-protected-resource${mcpPath}`;
  const metadataUrl = new URL(metadataPath, resourceUrl).href;
  const challenge = (scope: string, error?: string) =>
    `Bearer resource_metadata="${metadataUrl}", scope="${scope}"${error ? `, error="${error}"` : ""}`;
  const metadata = {
    resource: config.serverUrl,
    authorization_servers: [`https://${config.domain}/`],
    scopes_supported: ["expenses:read", "expenses:write"],
    bearer_methods_supported: ["header"],
    resource_name: "Open Expense Splitter",
  };
  const mcpCors = cors({
    origin: config.allowedOrigins,
    allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type", "MCP-Protocol-Version", "Mcp-Session-Id", "Last-Event-ID", "X-Request-ID"],
    exposeHeaders: ["WWW-Authenticate", "MCP-Protocol-Version", "X-Request-ID"],
  });
  router.use(mcpPath, mcpCors);
  router.use(metadataPath, mcpCors);
  router.use("/.well-known/oauth-protected-resource", mcpCors);
  router.get(metadataPath, (c) => c.json(metadata));
  router.get("/.well-known/oauth-protected-resource", (c) => c.json(metadata));
  router.use(mcpPath, bodyLimit({ maxSize: 65536 }));
  router.all(mcpPath, async (c) => {
    const requestId = c.get("requestId") || crypto.randomUUID();
    c.header("X-Request-ID", requestId);
    const origin = c.req.header("Origin");
    if (new URL(c.req.url).host !== resourceUrl.host || (origin && !config.allowedOrigins.includes(origin))) {
      console.warn(`[mcp:${requestId}] rejected request host or Origin`);
      return c.json({ error: "Forbidden origin" }, 403);
    }
    const header = c.req.header("Authorization");
    if (!header || !/^Bearer \S+$/i.test(header)) {
      c.header("WWW-Authenticate", challenge("expenses:read expenses:write"));
      return c.json({ error: "OAuth access token required" }, 401);
    }
    const token = header.slice(7);
    let claims: Awaited<ReturnType<ApiClient["verifyAccessToken"]>>;
    try {
      claims = await auth0.verifyAccessToken({ accessToken: token, requiredClaims: ["sub", "exp"] });
      if (!claims.sub || claims.sub.endsWith("@clients") || !claims.exp) throw new Error("User access token required");
    } catch (error) {
      console.warn(`[mcp:${requestId}] access token rejected`, error instanceof Error ? error.name : "Unknown error");
      c.header("WWW-Authenticate", challenge("expenses:read", "invalid_token"));
      return c.json({ error: "Invalid or expired OAuth access token" }, 401);
    }
    const scopes = typeof claims.scope === "string" ? claims.scope.split(/\s+/) : [];
    let parsedBody: unknown;
    if (c.req.method === "POST") {
      try { parsedBody = await c.req.json(); }
      catch {
        return c.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
      }
    }
    let scope = "expenses:read";
    if (parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody)) {
      const message = parsedBody as { method?: unknown; params?: { name?: unknown } };
      if (message.method === "tools/call" && typeof message.params?.name === "string") {
        scope = MCP_TOOL_SCOPES[message.params.name] || scope;
      }
    }
    if (!scopes.includes(scope)) {
      c.header("WWW-Authenticate", challenge(scope, "insufficient_scope"));
      return c.json({ error: "Insufficient OAuth scope" }, 403);
    }
    const callApi = async (path: string, method = "GET", body?: unknown): Promise<CallToolResult> => {
      const requiredScope = method === "GET" ? "expenses:read" : "expenses:write";
      let phase = "OBO exchange";
      try {
        const exchanged = await auth0.getTokenOnBehalfOf(token, {
          audience: config.apiAudience, scope: requiredScope,
        });
        phase = "OBO scope verification";
        if (!exchanged.accessToken || !exchanged.grantedScopes.includes(requiredScope)) {
          throw new Error("Auth0 did not grant the requested downstream scope");
        }
        phase = "downstream API";
        const response = await apiFetch(new Request(new URL(path, resourceUrl), {
          method,
          headers: { Authorization: `Bearer ${exchanged.accessToken}`, "Content-Type": "application/json", "X-Request-ID": requestId },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }));
        const result = withoutProfilePictures(await response.json());
        const output = { status: response.status, data: result };
        return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output, ...(!response.ok ? { isError: true } : {}) };
      } catch (error) {
        const providerCode = error instanceof TokenExchangeError ? error.cause?.error : undefined;
        const status = error instanceof TokenExchangeError ? error.statusCode : undefined;
        const diagnostic = {
          code: phase === "OBO exchange" ? "auth0_exchange_failed" :
            phase === "OBO scope verification" ? "downstream_scope_missing" : "downstream_api_failed",
          phase, requestId,
          ...(providerCode && OAUTH_ERROR_CODES.has(providerCode) ? { oauthError: providerCode } : {}),
          ...(typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599 ? { httpStatus: status } : {}),
        };
        console.error(`[mcp:${requestId}] ${method} ${path}: ${phase} failed`, error instanceof Error ? error.name : "Unknown error", diagnostic);
        const details = [
          `Failure stage: ${phase}.`,
          ...(diagnostic.oauthError ? [`OAuth error: ${diagnostic.oauthError}.`] : []),
          ...(diagnostic.httpStatus ? [`HTTP status: ${diagnostic.httpStatus}.`] : []),
          `Reference: ${requestId}.`,
        ].join(" ");
        return {
          isError: true, structuredContent: { error: diagnostic },
          content: [{ type: "text", text: `Unable to authorize or complete the expense API request. No API-key fallback was attempted. ${details}` }],
        };
      }
    };
    const server = createToolsServer(scopes, callApi);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 65536 });
    try {
      await server.connect(transport);
      return await transport.handleRequest(c.req.raw, { ...(parsedBody === undefined ? {} : { parsedBody }) });
    } finally {
      await server.close();
    }
  });
  return router;
}
