import type { AuthContext } from "../../auth";

type Claims = {
  sub?: string;
  email?: unknown;
  aud?: string | string[];
  exp?: number;
  scope?: unknown;
  name?: unknown;
  picture?: unknown;
};

export function authContextFromClaims(claims: Claims, apiAudience?: string): AuthContext {
  if (!claims.sub) throw new Error("Token is missing its subject");
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const isApiToken = apiAudience && audiences.includes(apiAudience);
  if (isApiToken && (!claims.exp || claims.sub.endsWith("@clients"))) {
    throw new Error("API access requires an expiring user access token");
  }
  return {
    userId: claims.sub, sub: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    ...(!isApiToken && typeof claims.name === "string" ? { name: claims.name } : {}),
    ...(!isApiToken && typeof claims.picture === "string" ? { picture: claims.picture } : {}),
    ...(isApiToken ? { apiScopes: typeof claims.scope === "string" ? claims.scope.split(/\s+/).filter(Boolean) : [] } : {}),
  };
}

// Delegated access is deliberately limited to the routes exposed by MCP.
export function delegatedRouteScope(method: string, path: string): string | undefined {
  if (method === "GET" && (path === "/api/me" || path === "/api/contacts" ||
      path === "/api/groups" || path === "/api/spendings" ||
      /^\/api\/groups\/[^/]+\/balances$/.test(path))) return "expenses:read";
  if (method === "POST" && (path === "/api/groups" || path === "/api/spendings")) return "expenses:write";
  if (method === "PATCH" && (/^\/api\/groups\/[^/]+$/.test(path) || /^\/api\/spendings\/[^/]+$/.test(path))) return "expenses:write";
  return undefined;
}
