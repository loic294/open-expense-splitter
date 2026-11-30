const PERMISSIONS_VERSION = 1;
const SCOPES = ["expenses:read", "expenses:write"];

exports.onExecutePostLogin = async (event, api) => {
  if (event.connection?.strategy !== "email" ||
      event.user.app_metadata?.expense_permissions_version === PERMISSIONS_VERSION) return;

  try {
    const { MANAGEMENT_DOMAIN, MANAGEMENT_CLIENT_ID, MANAGEMENT_CLIENT_SECRET,
      MCP_AUDIENCE, API_AUDIENCE } = event.secrets;
    if (!MANAGEMENT_DOMAIN || /[/:?#@\s]/.test(MANAGEMENT_DOMAIN) ||
        !MANAGEMENT_CLIENT_ID || !MANAGEMENT_CLIENT_SECRET) {
      throw new Error("invalid_management_configuration");
    }
    const audiences = [MCP_AUDIENCE, API_AUDIENCE];
    if (audiences.some(audience => !audience || new URL(audience).protocol !== "https:") ||
        MCP_AUDIENCE === API_AUDIENCE) throw new Error("invalid_expense_audiences");

    const origin = `https://${MANAGEMENT_DOMAIN}`;
    const cacheKey = `expense-management-${MANAGEMENT_CLIENT_ID}`;
    let token = api.cache.get(cacheKey)?.value;
    if (!token) {
      const response = await fetch(`${origin}/oauth/token`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "client_credentials", client_id: MANAGEMENT_CLIENT_ID,
          client_secret: MANAGEMENT_CLIENT_SECRET,
          audience: `${origin}/api/v2/`, scope: "update:users",
        }),
      });
      if (!response.ok) throw new Error(`management_token_http_${response.status}`);
      const result = await response.json();
      if (typeof result.access_token !== "string" || !result.access_token ||
          result.token_type?.toLowerCase() !== "bearer" ||
          !Number.isFinite(result.expires_in) || result.expires_in <= 60) {
        throw new Error("invalid_management_token");
      }
      token = result.access_token;
      const cached = api.cache.set(cacheKey, token, {
        ttl: Math.min(result.expires_in - 60, 3600) * 1000,
      });
      if (cached.type === "error") console.warn("[expense-permissions] token cache unavailable");
    }
    const response = await fetch(
      `${origin}/api/v2/users/${encodeURIComponent(event.user.user_id)}/permissions`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          permissions: audiences.flatMap(resource_server_identifier =>
            SCOPES.map(permission_name => ({ resource_server_identifier, permission_name }))),
        }),
      },
    );
    if (!response.ok) {
      if (response.status === 401) api.cache.delete(cacheKey);
      throw new Error(`permission_assignment_http_${response.status}`);
    }
    api.user.setAppMetadata("expense_permissions_version", PERMISSIONS_VERSION);
  } catch (error) {
    const code = error instanceof Error &&
      /^(invalid_management_configuration|invalid_expense_audiences|invalid_management_token|management_token_http_\d{3}|permission_assignment_http_\d{3})$/.test(error.message)
      ? error.message : "permission_provisioning_failed";
    console.error(`[expense-permissions] ${code}`);
    api.access.deny("Expense permissions could not be provisioned. Please retry or contact support.");
  }
};
