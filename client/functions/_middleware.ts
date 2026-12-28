type ApiContext = {
  request: Request;
  env: {
    BACKEND_API?: { fetch(request: Request): Promise<Response> };
    DOCS_ORIGIN?: string;
  };
  next(): Promise<Response>;
};

export async function onRequest({ request, env, next }: ApiContext) {
  const url = new URL(request.url);
  const path = url.pathname;
  const isApi = path === "/api" || path.startsWith("/api/");
  const isDiscovery = path === "/.well-known/oauth-protected-resource" ||
    path.startsWith("/.well-known/oauth-protected-resource/");
  if (url.hostname === "open-expense-splitter.loicba.me" && !isApi && !isDiscovery) {
    return Response.redirect("https://openexpensesplitter.com/", 301);
  }
  if (env.DOCS_ORIGIN && (path === "/docs" || path.startsWith("/docs/"))) {
    const destination = new URL(env.DOCS_ORIGIN);
    destination.pathname = path.slice("/docs".length) || "/";
    destination.search = url.search;
    return Response.redirect(destination.href, 302);
  }
  if (!isApi && !isDiscovery) return next();
  if (!env.BACKEND_API) {
    console.error("[pages-api] Missing BACKEND_API service binding", { method: request.method, path });
    return Response.json({ error: "API service unavailable" }, { status: 503 });
  }
  return env.BACKEND_API.fetch(request);
}
