---
description: Configure the Open Expense Splitter MCP endpoint and Auth0 OAuth permissions so AI assistants can access expenses on a user's behalf.
---

# Set up MCP

MCP lets an AI assistant work with your expenses after you sign in and give permission. It uses your existing account, not a shared API key.

The server can read your profile, contacts, groups, expenses, and balances, and can create or update groups and expenses if you allow writing. It does not offer every app action.

The nine tools are `get_profile`, `list_contacts`, `list_groups` (including members), `list_expenses`, `get_balances`, `create_group`, `update_group`, `create_expense`, and `update_expense`. Both Node.js and Cloudflare Workers use the official MCP SDK's stateless Streamable HTTP transport with protocol version 2025-11-25. No separate service or database migration is required.

Clients obtain a short-lived access token whose audience is the MCP URL. The server validates it, then uses Auth0 On-Behalf-Of (OBO) token exchange to obtain an expense API token while preserving the user's identity. There are no user-managed API keys, personal tokens, or token-passthrough fallbacks.

MCP results and delegated OAuth API responses omit profile pictures, including embedded image data in group members and contacts. Other fields and complete group memberships are preserved. The web app still receives profile pictures for its avatars.

## 1. Pick the public address

For the hosted project, use:

```text
https://open-expense-splitter.loicba.me/api/mcp
```

Cloudflare uses `/api/mcp`. A direct Node.js or Docker backend uses `/mcp`, such as `https://api.example.com/mcp`. Use the exact full address without a trailing slash.

MCP stays disabled until `MCP_SERVER_URL` is set.

## 2. Prepare Auth0

This setup has more steps than ordinary web sign-in. Follow [Auth0's guide for calling APIs on a user's behalf](https://auth0.com/ai/docs/mcp/get-started/call-your-apis-on-users-behalf) in the same tenant as the app. The labels below are Auth0 settings, not values to invent.

1. In tenant **Settings > Advanced**, enable **Resource Parameter Compatibility Profile** and **Include Issuer in Authorization Responses**. Confirm that your tenant supports the on-behalf-of feature.
2. Create an API whose identifier exactly matches your MCP address. Add `expenses:read` and `expenses:write`, enable consent, and authorize intended users.
3. Create the linked application following Auth0's guide: `app_type: "resource_server"`, `resource_server_identifier` equal to the MCP URL, and `token_exchange.allow_any_profile_of_type: ["on_behalf_of_token_exchange"]`. This application lets the MCP server act as the signed-in user; it is **not** the website's SPA application.
4. Create or configure the downstream expense API with a **different identifier**, such as `https://app.example.com/api`, and the same read/write permissions. On the downstream API only, enable **Allow Skipping User Consent for Verifiable First-Party Clients**, which Auth0 requires for OBO. Keep this setting disabled on the MCP API so connector consent is still required.
5. Grant the linked application **user-delegated** access to the downstream API. Do not use a machine-to-machine grant.
6. Create a separate sign-in application for each assistant you connect. Use Authorization Code with **PKCE S256** and register the client's exact callback URLs.

For native clients, use public applications without a secret. If refresh tokens are needed, enable the refresh-token grant, offline access, and rotation.

Authorize intended users for the downstream scopes as well as granting the linked application access. The server requests only the scope needed for each call; machine subjects are rejected. Clients request `offline_access` when they need refresh tokens.

For a small deployment, pre-register known clients rather than enabling unrestricted registration. Auth0 offers [CIMD registration](https://auth0.com/docs/get-started/auth0-overview/create-applications/cimd-overview) and DCR subject to tenant features and policies; CIMD dynamic registration is Early Access. Use exact callback URLs from each client's setup screen or documentation, never wildcards or credentials shared across unrelated clients.

## 3. Configure the server

Keep the existing web-app Auth0 settings and add:

| Setting | What to enter |
| --- | --- |
| `MCP_SERVER_URL` | Your exact public MCP address |
| `AUTH0_API_AUDIENCE` | The different, downstream expense API identifier |
| `MCP_AUTH0_CLIENT_ID` | The linked resource-server application's client ID |
| `MCP_AUTH0_CLIENT_SECRET` | That linked application's secret |
| `MCP_ALLOWED_ORIGINS` | Optional exact browser origins, separated by commas |

For **Node.js**, use the server environment; remember to load its `.env` as shown in [Work locally](./local.md). For **Docker**, use the root `.env`.

For **Cloudflare with GitHub Actions**, put the non-secret settings under repository **Variables**, and `MCP_AUTH0_CLIENT_SECRET` under **Secrets**. The existing deployment workflow applies them when MCP is enabled.

For a manual Cloudflare deployment, put non-secret values in `server/wrangler.toml` under `[vars]` and upload the secret from `server`:

```sh
npx wrangler@4 secret put MCP_AUTH0_CLIENT_SECRET
```

Never give the server's linked-application secret to an assistant, place it in a `VITE_` variable, or commit it to Git.

## 4. Publish and connect

Deploy the server, sign in to the website once to create your expense profile, then follow [Connect an AI assistant](./mcp-clients.md).

A request without sign-in normally returns **401** with instructions for signing in. That is expected. Read-only permission hides write tools; to enable writing later, reconnect and consent to both `expenses:read` and `expenses:write`.

Discovery follows the configured path: `/.well-known/oauth-protected-resource/api/mcp` on Cloudflare or `/.well-known/oauth-protected-resource/mcp` for direct servers. It is also available at `/.well-known/oauth-protected-resource`. The initial `401` advertises OAuth discovery and requests read/write consent. Attempted writes with read-only grants return `403 insufficient_scope`.

API access tokens are audience-checked and restricted to the exposed routes. Existing SPA login behavior is preserved. An enabled but incomplete MCP configuration fails explicitly.

Cloud-hosted assistants cannot reach your computer's `localhost`. Public connections need HTTPS. Local HTTP is accepted only on loopback addresses for development.

## Tool behavior

Group updates change only name, emoji, and description; memberships and invitations are preserved. Creation can include known contacts or temporary members but does not issue invitations.

Expense updates preserve omitted fields and cannot move an expense into another group. Payer and split IDs must belong to the group, and weighted splits must sum correctly. Write annotations tell clients these operations mutate data; client confirmations are not a server-enforced approval mechanism.

`list_expenses` supports `limit` (1-200) and `offset`. Follow `nextOffset` until it is null.

`get_balances` includes all group expenses and keeps original currencies separate, without conversion or a misleading mixed-currency total. It shares split, reimbursement, and settlement calculations with the web app. A positive member net means money is owed to that member.

No delete tools, profile edits, membership updates, invitations, or import/export tools are exposed.

## If it fails

Check the exact MCP address, the two different API identifiers, delegated permissions, and callback URLs. If a browser origin is rejected, add its exact origin to `MCP_ALLOWED_ORIGINS`; do not use a wildcard.

If the connector loads but tool calls fail, inspect the tool error's **failure stage**, **OAuth error**, **HTTP status** (when available), and **reference**. The same reference appears in Worker logs. An **OBO exchange** failure means the connector token passed the MCP checks, but Auth0 rejected the downstream exchange; reconnecting alone may not fix it. Check the linked application's credentials, token-exchange configuration, downstream user grant, and the user's downstream permissions.

An Auth0 log saying **The API must have "Allow Skipping User Consent for Verifiable First-Party Clients" enabled** requires enabling that setting on the downstream API, not on the MCP API. This does not replace user permissions or per-application grants.

Diagnostics intentionally omit provider descriptions, response bodies, headers, tokens, and secrets. Share only the safe error code, stage, status, and reference when troubleshooting.

To disable MCP, remove `MCP_SERVER_URL` and the MCP client credentials and redeploy. Do not switch to a shared bearer token as a workaround.
