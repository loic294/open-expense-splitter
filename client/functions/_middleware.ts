type ApiContext = {
  request: Request;
  env: { BACKEND_API?: { fetch(request: Request): Promise<Response> } };
  next(): Promise<Response>;
};

export async function onRequest({ request, env, next }: ApiContext) {
  const path = new URL(request.url).pathname;
  const isApi = path === "/api" || path.startsWith("/api/");
  const isDiscovery = path === "/.well-known/oauth-protected-resource" ||
    path.startsWith("/.well-known/oauth-protected-resource/");
  if (!isApi && !isDiscovery) return next();
  if (!env.BACKEND_API) {
    console.error("[pages-api] Missing BACKEND_API service binding", { method: request.method, path });
    return Response.json({ error: "API service unavailable" }, { status: 503 });
  }
  return env.BACKEND_API.fetch(request);
}
