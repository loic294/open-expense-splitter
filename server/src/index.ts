import { serve } from "@hono/node-server";
import db, { initializeDB } from "./db";
import { verifyNodeToken } from "./auth";
import { createApiApp } from "./app/createApiApp";
import { createSqliteD1Database } from "./platform/sql-adapter";
import { readMcpConfig } from "./mcp/config";

initializeDB();

function getFrontendBaseUrl() {
  const url =
    process.env.APP_BASE_URL ||
    process.env.PUBLIC_FRONTEND_URL ||
    process.env.FRONTEND_URL ||
    "http://localhost:5173";

  // Ensure we use the canonical APP_BASE_URL for invite links.
  // If only PUBLIC_FRONTEND_URL is set (e.g., *.pages.dev), warn about missing APP_BASE_URL.
  if (!process.env.APP_BASE_URL && process.env.PUBLIC_FRONTEND_URL) {
    console.warn(
      "[Warning] APP_BASE_URL not set. Invite links will use PUBLIC_FRONTEND_URL. " +
        "Set APP_BASE_URL to your canonical domain for correct invite links.",
    );
  }

  return url;
}

function getAllowedCorsOrigins(): string[] {
  const origins = new Set<string>([
    "http://localhost:5173",
    "http://localhost:3000",
  ]);

  const configuredOrigins = [
    process.env.PUBLIC_FRONTEND_URL,
    process.env.APP_BASE_URL,
    process.env.FRONTEND_URL,
  ];

  for (const origin of configuredOrigins) {
    if (origin) {
      origins.add(origin.replace(/\/$/, ""));
    }
  }

  return Array.from(origins);
}

const app = createApiApp({
  db: createSqliteD1Database(db),
  verifyToken: verifyNodeToken,
  getAllowedCorsOrigins,
  getFrontendBaseUrl,
  appName: "Open Expense Splitter API",
  healthMessage: "Backend is running",
  runtime: "node",
  mcp: readMcpConfig(process.env),
});

const port = parseInt(process.env.PORT || "3000", 10);

serve({ fetch: app.fetch, port }, () => {
  console.log(`Server running on http://localhost:${port}`);
});
