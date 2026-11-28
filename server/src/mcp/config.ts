export type McpConfig = {
  serverUrl: string;
  domain: string;
  apiAudience: string;
  clientId: string;
  clientSecret: string;
  allowedOrigins: string[];
};

export type McpEnvironment = {
  AUTH0_DOMAIN?: string;
  AUTH0_API_AUDIENCE?: string;
  MCP_SERVER_URL?: string;
  MCP_AUTH0_CLIENT_ID?: string;
  MCP_AUTH0_CLIENT_SECRET?: string;
  MCP_ALLOWED_ORIGINS?: string;
};

export function readMcpConfig(env: McpEnvironment): McpConfig | undefined {
  if (!env.MCP_SERVER_URL) {
    if (env.MCP_AUTH0_CLIENT_ID || env.MCP_AUTH0_CLIENT_SECRET) {
      throw new Error("MCP_SERVER_URL is required when MCP credentials are configured");
    }
    return undefined;
  }
  for (const key of ["AUTH0_DOMAIN", "AUTH0_API_AUDIENCE", "MCP_AUTH0_CLIENT_ID", "MCP_AUTH0_CLIENT_SECRET"] as const) {
    if (!env[key]) throw new Error(`Missing MCP configuration: ${key}`);
  }
  const serverUrl = new URL(env.MCP_SERVER_URL);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(serverUrl.hostname);
  if ((serverUrl.protocol !== "https:" && !(local && serverUrl.protocol === "http:")) ||
      !["/mcp", "/api/mcp"].includes(serverUrl.pathname) || serverUrl.search || serverUrl.hash || serverUrl.username || serverUrl.password) {
    throw new Error("MCP_SERVER_URL must use exactly /mcp or /api/mcp on an HTTPS URL (HTTP is allowed on loopback for development)");
  }
  if (env.AUTH0_API_AUDIENCE === serverUrl.href) {
    throw new Error("AUTH0_API_AUDIENCE must differ from the MCP resource audience");
  }
  const domain = env.AUTH0_DOMAIN!;
  if (new URL(`https://${domain}`).host !== domain || domain.includes("/") || domain.includes("@")) {
    throw new Error("AUTH0_DOMAIN must be a hostname, not a URL");
  }
  const allowedOrigins = (env.MCP_ALLOWED_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean);
  for (const origin of allowedOrigins) {
    if (new URL(origin).origin !== origin) throw new Error("MCP_ALLOWED_ORIGINS must contain exact origins");
  }
  return {
    serverUrl: serverUrl.href, domain,
    apiAudience: env.AUTH0_API_AUDIENCE!,
    clientId: env.MCP_AUTH0_CLIENT_ID!,
    clientSecret: env.MCP_AUTH0_CLIENT_SECRET!,
    allowedOrigins,
  };
}
