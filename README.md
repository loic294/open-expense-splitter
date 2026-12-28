# Open Expense Splitter

A full-stack application for tracking and splitting spending across groups. Built with React + Vite on the frontend and Node.js + Hono on the backend, with SQLite for persistent data storage and Auth0 for user authentication. Supports deployment to Cloudflare Workers and D1 databases.

<img width="5088" height="3648" alt="image" src="https://github.com/user-attachments/assets/6395598f-fe26-4674-979f-283aeb211fb7" />

## Help and development documentation

The public domain layout is:

| Site | Address |
| --- | --- |
| Promotional website | https://openexpensesplitter.com |
| Expense app | https://app.openexpensesplitter.com |
| Help and development documentation | https://docs.openexpensesplitter.com |

See [the deployment guide](docs/development/deploy-cloudflare.md#move-the-hosted-sites-to-the-new-domains) for Cloudflare setup and migration prerequisites. The old app address remains available for syncing offline changes.

Run `npm run docs:dev` to edit the VitePress site. Client production builds and frontend Docker images include it at `/docs/`. See [updating the documentation](docs/development/documentation.md) for builds and screenshot capture.

The promotional website is an Astro static site in `website/`, with native Web Components for the interactive demonstration. Run `npm run website:dev` to preview it, `npm run website:build` to check and build it, and `npm run test:website` for desktop/mobile navigation and interaction checks. Fonts and optimized app screenshots are served locally. Pricing distinguishes free hosted access today from always-free self-hosted software, subject to the repository's non-commercial license and your own infrastructure costs.

## Features

- 🔐 **User Authentication** - Secure login via Auth0
- 💾 **Persistent Data** - SQLite database with automatic persistence
- 📊 **Spending Tracking** - Track individual and batch spending
- **Report insights** - Switch above the group summary to four interactive expense pie charts: payer, each member's split share, category, and tags. Click slices or select checkboxes to filter all charts (any selected option within a chart, combined across charts); clear filters to reset. Split-share selections include whole expenses involving those members. Multi-tag expenses contribute equally to each tag, and reimbursements are excluded. Reports use the group's display currency and wait for exchange rates rather than mixing currencies.
- 🔒 **Data Privacy** - Users can only view their own data
- 📱 **Responsive UI** - Hamburger navigation and editable expense cards on mobile; tables on desktop. Cards show name, amount/split, and date/currency, with other settings collapsed by default.
- 📥 **CSV Import** - Map columns and preview transactions before importing. Quote tags containing commas: `"Paris, Amsterdam", London` imports as two tags, `Paris, Amsterdam` and `London`. Inside a CSV cell, escape those quotes using CSV's doubled-quote format.
- 🚀 **Hot Reload** - Development with instant reload
- ☁️ **Serverless Ready** - Deploy to Cloudflare Workers + Pages
- **Offline PWA** - Install the app and edit expenses, profile, group details, currency, columns, and category/tag emojis offline. Changes are saved on the device and replayed on reconnect.

## Offline use

Sign in online once and wait for **Ready for offline use** before disconnecting. App files, group expenses, profile, and settings are stored locally. Previously loaded contacts and exchange rates are also available; uncached exchange rates require internet. Installation requires HTTPS (or localhost); on iOS, use Safari's **Add to Home Screen**.

Changes survive reloads and are replayed in order while the app is open, including after reconnecting or reopening it. If another device changed an item, syncing pauses: compare the versions and choose **Keep local changes** or **Use server version**. Rejected changes stay saved for retry. An expired Auth0 session requires signing in again before replay.

Invitations, membership changes, new groups, and CSV imports require internet. Sync pending changes before these operations. App updates wait until the local queue is empty.

Local data is account-scoped but is not encrypted by the app. Logging out disables offline access; it preserves unsynced changes for the same account's next sign-in. Clearing browser/site data deletes local copies and any unsynced changes. Avoid offline use on shared devices.

The production build bundles all styles and precaches app assets (no CSS CDN is needed). Use Node.js 20.19+ in the Node 20 release line for local workspace builds, matching the frontend Docker image and CI. Offline service workers are disabled in Vite development; test with `npm run build --workspace=client` and `npm run preview --workspace=client`. Deploy API migration `0004_offline_operations.sql` before the new frontend; Docker initializes the same table automatically.

Offline regression tests run with `npm test`. For production service-worker tests, install Chromium with `npx playwright install chromium`, then run `npm run test:pwa` (desktop and mobile, including real offline reloads).

## Cloudflare API routing

Cloudflare serves the app's API at the app's own `/api` path. Pages Functions forward `/api/*` and OAuth protected-resource discovery to the API Worker using the `BACKEND_API` service binding in `client/wrangler.toml`. The original public URL, authentication headers, body, response status and OAuth challenges are preserved; other pages and assets remain static. Cloudflare frontend builds use same-origin requests instead of embedding the `workers.dev` URL.

The marketing and standalone docs sites use separate Workers Static Assets deployments. They do not receive app authentication tokens or proxy API requests. The existing MCP URL and Auth0 API audience below remain unchanged during the website-domain migration.

Local and Docker deployments still use their configured backend URL (for example, `http://localhost:3000`). The direct Worker URL remains available for diagnostics.

## MCP with OAuth

An optional MCP endpoint (`/api/mcp` on Cloudflare, `/mcp` for direct Node/Docker deployments) exposes nine tools: `get_profile`, `list_contacts`, `list_groups` (including members), `list_expenses`, `get_balances`, `create_group`, `update_group`, `create_expense`, and `update_expense`. It uses the official MCP SDK's stateless Streamable HTTP transport (protocol version 2025-11-25), on both Node and Cloudflare Workers. No separate service or database migration is required.

Users sign in through the **existing Auth0 tenant**, with their existing account. Clients obtain a short-lived access token whose audience is the MCP URL. The server validates that token, then uses **Auth0 On-Behalf-Of (OBO) token exchange** to obtain a token for the expense API, preserving the user's identity. There are no user-managed API keys, personal tokens, or token-passthrough fallbacks. The OBO application's secret stays on the server; do not give it to MCP clients.

### Auth0 setup

Follow [Auth0's OBO setup guide](https://auth0.com/ai/docs/mcp/get-started/call-your-apis-on-users-behalf) in the same tenant used by the web app:

1. Enable **Resource Parameter Compatibility Profile** and **Include Issuer in Authorization Responses** in tenant **Settings > Advanced**. Confirm that these features and OBO are available in your tenant.
2. Register an Auth0 API for the MCP server. Its identifier must exactly equal `MCP_SERVER_URL`, including `/api/mcp` on Cloudflare or `/mcp` on a direct server, with no trailing slash. Define `expenses:read` and `expenses:write` scopes. Enable user consent and grant the intended users those permissions.
3. Create the linked OBO application using Auth0's documented `app_type: "resource_server"`, `resource_server_identifier` equal to the MCP URL, and `token_exchange.allow_any_profile_of_type: ["on_behalf_of_token_exchange"]`. Its credentials become `MCP_AUTH0_CLIENT_ID` and `MCP_AUTH0_CLIENT_SECRET`; this is **not** the existing SPA application.
4. Register the downstream expense API with a **different** identifier (`AUTH0_API_AUDIENCE`) and the same scopes. On this downstream API only, enable **Allow Skipping User Consent for Verifiable First-Party Clients**; Auth0 requires it for OBO exchanges. Keep it disabled on the MCP API so connector consent remains required. Grant the linked MCP application **user-delegated** access to those scopes on the downstream API, and authorize the intended users. The MCP server requests only the scope needed for each call. Do not substitute a client-credentials grant: machine subjects are rejected.
5. Register OAuth applications for the desired clients, with Authorization Code + **PKCE S256**, exact client-supplied redirect URIs, and user-delegated access to the MCP API. These are separate from the linked OBO application's credentials. Native clients should use public clients without a client secret. If refresh tokens are needed, enable the refresh-token grant, API offline access and refresh-token rotation; clients request `offline_access`.

For a small initial deployment, pre-register known clients rather than enabling unrestricted registration. Claude and ChatGPT support configured OAuth client credentials. For clients that require registration discovery, Auth0 supports [CIMD registration](https://auth0.com/docs/get-started/auth0-overview/create-applications/cimd-overview) and DCR, subject to tenant features and policies. CIMD dynamic registration is currently Early Access. Use exact callback URLs from the client's setup screen or official documentation; do not use wildcard redirects or share one client's credentials across unrelated clients.

### Server configuration

Keep the existing `AUTH0_DOMAIN` and `AUTH0_CLIENT_ID` for web login. Add:

| Variable | Purpose |
| --- | --- |
| `MCP_SERVER_URL` | Canonical public HTTPS endpoint, e.g. `https://open-expense-splitter.loicba.me/api/mcp`; unset disables MCP |
| `AUTH0_API_AUDIENCE` | Downstream Auth0 API identifier, e.g. `https://open-expense-splitter.loicba.me/api` |
| `MCP_AUTH0_CLIENT_ID` | Linked resource-server application's client ID |
| `MCP_AUTH0_CLIENT_SECRET` | Linked application's confidential OBO credential |
| `MCP_ALLOWED_ORIGINS` | Optional comma-separated exact browser origins; an unlisted `Origin` is rejected |

Node/Docker: set these in the server environment (root `.env` for Compose). The development server does not load `.env` itself; supply variables to the process. HTTP is accepted only on loopback for development. Cloud-hosted clients cannot reach your localhost.

Cloudflare: set the four non-secret variables above in Wrangler's `[vars]` and upload `MCP_AUTH0_CLIENT_SECRET` with `wrangler secret put`. With GitHub Actions, use repository **variables** for non-secrets and the repository **secret** `MCP_AUTH0_CLIENT_SECRET`; `deploy-cloudflare.yml` injects them when `MCP_SERVER_URL` is configured. Incomplete enabled configurations fail explicitly. To disable the endpoint, unset `MCP_SERVER_URL` and the MCP client credentials and redeploy.

Discovery follows the configured MCP path: `/.well-known/oauth-protected-resource/api/mcp` on Cloudflare or `/.well-known/oauth-protected-resource/mcp` for direct `/mcp` deployments. It is also available at `/.well-known/oauth-protected-resource`. The initial `401` advertises OAuth discovery and requests read/write consent. Read-only grants remain supported: write tools are hidden and attempted writes receive `403 insufficient_scope`. Reconnect with `expenses:read expenses:write` when enabling writes. API access tokens are audience-checked and restricted to the exposed routes; existing SPA login behavior is preserved.

### Client setup and compatibility

Use `https://open-expense-splitter.loicba.me/api/mcp` everywhere. Complete the server's Auth0 configuration and deployment before finishing a connection. Sign into the expense web app once first so the existing account has an expense profile.

Each connector needs its **own** Auth0 application and user-delegated grant to the MCP API. Web connectors use their client-specific ID and secret; public native clients use a client ID and PKCE without a secret. Never supply the server's `MCP_AUTH0_CLIENT_SECRET`, a bearer header, or a machine-to-machine grant. Register exact callback URLs, not wildcards. If the client cannot show its callback until the server is live, defer its registration, deploy the server, then return to that client.

The guided setup wizard's stage 4 creates or reuses these connector applications after your confirmation, configures their callbacks and refresh tokens, enables the selected existing login connections, and grants user-delegated MCP access. It displays the client ID and saves confidential clients' secrets directly to your private `.env` (for example, `CHATGPT_CLIENT_ID` and `CHATGPT_CLIENT_SECRET`), with optional clipboard copying. These are application credentials generated by Auth0, not personal API tokens. Tenant settings, API definitions and user-role assignment remain separate setup steps; connector sign-in and consent remain manual. Replace the wizard in the same directory and rerun it to retain saved progress and credentials.

#### Claude

1. Open [Customize > Connectors](https://claude.ai/customize/connectors), then **+ Add > Add custom connector**. Enter **Expense Splitter** and the MCP URL.
2. Continue through the detected authentication settings. Choose **Sign in now** or **Sign in when needed**, not **No sign in**.
3. Under **OAuth client**, choose **Use your own OAuth client**. Enter the Claude-specific client ID and, for a confidential application, its client secret. Do not use automatic registration for this setup.
4. In that Auth0 application's **Allowed Callback URLs**, register `https://claude.ai/api/mcp/auth_callback`.
5. Click **Add**, then **Connect** if shown. Complete Auth0 sign-in and consent with the existing expense account.
6. In a new chat, click **+ > Connectors** and enable Expense Splitter.

For Team/Enterprise, an authorized owner creates the connector under **Organization settings > Connectors > Add > Custom > Web**; members then connect individually under Customize. Free accounts are limited to one custom connector. The endpoint must be publicly reachable on HTTPS port 443, even when using Claude Desktop or mobile. Sources: [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [OAuth client choices and callback](https://claude.com/docs/connectors/custom/add-unlisted).

#### ChatGPT

1. On the web, open [Plugins](https://chatgpt.com/plugins), then **+ > Add custom MCP server**. Enter **Expense Splitter**, the MCP URL under **Connection**, and choose **OAuth**.
2. Supply the ChatGPT-specific static OAuth client ID and secret in the available credential inputs. OpenAI documents static credentials but not their exact current field labels; do not substitute automatic registration or **No authentication**.
3. Copy the **exact redirect URI** from the MCP server's management screen into its Auth0 application's **Allowed Callback URLs**. With the required advertised RFC 9207 issuer-response support, ChatGPT uses `https://chatgpt.com/connector_platform_oauth_redirect`; otherwise it uses a connection-specific redirect. The wizard checks discovery before suggesting the shared URL.
4. Acknowledge **I understand and want to continue**, then **Create as a plugin**. Complete sign-in and consent and review the discovered tools.
5. Install the plugin, start a new conversation, type **@**, and select it. After server tool changes, open the connection under Plugins and click **Refresh**.

Full read/write custom MCP requires an eligible Business/Enterprise/Edu workspace and creation permissions; do not assume a Pro account supports this write flow. Availability and workspace policies can block creation. Sources: [custom MCP setup](https://developers.openai.com/api/docs/guides/custom-mcp-server), [connect ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt), [OAuth and redirect selection](https://developers.openai.com/plugins/build/auth.md).

#### Gemini CLI

1. Create a public Auth0 **Native** application with token-endpoint authentication **None**, Authorization Code/PKCE and refresh-token support. For this configuration, register exactly `http://localhost:8765/oauth/callback`. Port 8765 is our chosen fixed port, not Gemini's default random port.
2. Merge the following entry into `mcpServers` in `~/.gemini/settings.json`, replacing the client-ID placeholder. Preserve other settings and servers:

```json
{
  "mcpServers": {
    "expenses": {
      "httpUrl": "https://open-expense-splitter.loicba.me/api/mcp",
      "trust": false,
      "oauth": {
        "enabled": true,
        "clientId": "<GEMINI_CLI_CLIENT_ID>",
        "redirectUri": "http://localhost:8765/oauth/callback",
        "scopes": ["openid", "profile", "email", "offline_access", "expenses:read", "expenses:write"],
        "audiences": ["https://open-expense-splitter.loicba.me/api/mcp"]
      }
    }
  }
}
```

3. Run `gemini` on a local computer with a browser. At its interactive prompt, run `/mcp auth expenses` and complete Auth0 sign-in and consent.
4. Run `/mcp` to inspect the server, then ask Gemini to use `get_profile` and `list_groups`. `/mcp auth expenses` also reauthenticates the connection when needed.

Do not add `clientSecret` or a bearer header. `offline_access` and the API's **Allow Offline Access** setting are required for Auth0 refresh tokens; the CLI refreshes available tokens automatically. Sources: [MCP/OAuth configuration](https://geminicli.com/docs/tools/mcp-server/), [settings locations](https://github.com/google-gemini/gemini-cli/blob/main/docs/reference/configuration.md).

#### Gemini web and mobile

1. On a computer, open [Gemini](https://gemini.google.com), then **Settings > Connected Apps**. If absent, look under **Personal Intelligence > Connected Apps**.
2. Under **Custom apps**, enter the MCP URL in **Add a custom app link to get started**, or click **Add a custom app**.
3. Expand **Advanced features > Show more** to configure pre-registered credentials. Google's developer guide calls these **Client ID** and **Client Secret**; use the Gemini-specific application, not the OBO application.
4. Obtain the **full exact callback** from the connection/authorization flow before registering it in Auth0. Google's developer examples use `oauth-redirect.googleusercontent.com/r/*` or `/a/*`, but those patterns are **not** valid exact Auth0 callbacks. If the UI does not expose the necessary callback or credentials, defer this client rather than inventing values.
5. Click **Next** and complete authorization. In a prompt, type **@** and select the custom app. A web-created connection can also be used on mobile; explicitly approve write actions.

Requires a personal US Google account, age 18+, English, and Gemini History enabled; work/school accounts are not currently eligible. Google's developer OAuth guide additionally requires `registration_endpoint` in authorization-server discovery. The wizard defers Gemini web when that field is absent; it does not enable public dynamic registration automatically. Gemini CLI does not have this additional requirement. Verify the actual web flow before claiming compatibility. Under **More details**, use **Disconnect** before reauthorization or **Remove app** to remove it. Sources: [Gemini eligibility and UI](https://support.google.com/gemini/answer/17209137?hl=en), [Google OAuth requirements](https://developers.google.com/connected-apps/mcp/oauth).

#### GitHub Copilot: VS Code, CLI and desktop

1. In VS Code, choose the **Copilot** session target. Run **Chat: Open Customizations > MCP Servers**, then under **User**, choose **Add Server (+) > HTTP**.
2. Enter the MCP URL, server ID **expenses**, then **Global > Copilot Global**. Review the trust prompt.
3. For the VS Code **connected-editor OAuth** path, register both `http://127.0.0.1:33418` and `https://vscode.dev/redirect` in the public Auth0 Native application's callbacks. These are documented VS Code callbacks, **not** verified standalone CLI/app callbacks.
4. Merge this native Copilot entry into `~/.copilot/mcp-config.json`, replacing the public client-ID placeholder. Preserve existing servers; do not use the deprecated `.vscode/mcp.json` nested `oauth` format for this native destination:

```json
{
  "mcpServers": {
    "expenses": {
      "type": "http",
      "url": "https://open-expense-splitter.loicba.me/api/mcp",
      "tools": ["*"],
      "oauthClientId": "<COPILOT_CLIENT_ID>",
      "oauthScopes": ["openid", "profile", "email", "offline_access", "expenses:read", "expenses:write"],
      "oauthPublicClient": true
    }
  }
}
```

5. In VS Code, complete the authentication prompt or use **Authenticate** in the server's session actions if offered. Verify a real tool call.
6. In Copilot CLI, run `copilot`, open `/mcp`, and select **expenses**. In the desktop app, use **Customize > MCP > add a custom server**, or the automatically available CLI-configured entry; manage sign-in under **Customize > Installed** when offered.

The native CLI/app setup docs do **not** publish a fixed MCP OAuth callback or a universal authentication command. Before authorizing those standalone surfaces, obtain and register their actual `redirect_uri`; do not assume Auth0 accepts arbitrary loopback ports or that VS Code's callbacks apply. Keep standalone support pending if callback registration cannot be made reliable. Shared configuration is not proof that each surface has authenticated successfully.

Sources: [VS Code setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers), [native config schema](https://code.visualstudio.com/docs/agents/reference/mcp-configuration.md), [connected-editor OAuth callbacks](https://code.visualstudio.com/api/extension-guides/ai/mcp.md), [Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers), [desktop customization](https://docs.github.com/en/copilot/how-tos/github-copilot-app/customize-github-copilot-app).

**Unsupported surfaces:** GitHub Copilot cloud agent and code review do [not support repository-configured remote OAuth MCP servers](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/configure-mcp-servers). There is no API-token workaround. Microsoft 365 Copilot, Copilot Studio and consumer Microsoft Copilot are different products and are not configured by these GitHub Copilot steps.

For each connection, verify Auth0 sign-in and consent, `get_profile`, `list_groups`, a disposable approved read/write operation, and token refresh. Client token-endpoint authentication details and refresh-scope requests vary; the cited platform docs do not establish universal `client_secret_post`/`client_secret_basic` behavior. Local server protocol/OBO tests are not certification of every client.

### Tool behavior

Group updates change only name, emoji and description; memberships and invitations are preserved. Creation can include known contacts or temporary members but does not issue invitations. Expense updates preserve omitted fields and cannot move an expense into another group. Payer and split IDs must belong to the group; weighted splits must sum correctly. Write annotations tell clients these operations mutate data; client confirmations are not a server-enforced approval mechanism.

`list_expenses` supports `limit` (1-200) and `offset`; follow `nextOffset` until null. `get_balances` includes **all** group expenses and keeps original currencies separate, without conversion or a misleading mixed-currency total. It shares split, reimbursement and settlement calculations with the web app. Positive member net means money is owed to that member. No delete tools, profile edits, membership updates, invitations, or import/export tools are exposed.

## Appearance and analytics

The default light/dark themes use `#FFC700` primary actions with blue/teal secondary colors. **Profile > Appearance** offers all bundled DaisyUI themes, system appearance, a personal override for group themes, and custom theme CSS from the [DaisyUI generator](https://daisyui.com/theme-generator/). Paste the full `@plugin "daisyui/theme"` export: the editor removes its wrapper, metadata, unsupported properties, and surrounding page styles automatically, and normalizes quoted `color-scheme` values. Supported theme values are still validated; imports and URLs are never applied. Only the cleaned declarations are saved. Built-in choices save and preview immediately; custom CSS uses **Apply and save custom theme**.

Group owners choose a theme in **Group settings**. It applies only on that group's pages; **Follow personal theme** leaves each member's preference unchanged. Theme settings persist to the API and participate in offline sync. Apply migration `0005_add_theme_preferences.sql` before deploying the frontend (Docker initializes the same columns). Account-matched cached settings are restored by an inline, pre-render script in both Cloudflare HTML and the offline app shell, without preference cookies or personalized HTML caching.

Frontend Docker builds now use the repository root as their context (`docker build -f client/Dockerfile .`) so the browser and API share the same theme validation rules. Compose supplies that context and mounts the shared validator for development.

Umami uses the self-hosted instance at `https://analytics.loicbellemarealford.ca` and website ID `6b5a8a72-b180-4df8-9c2b-b4bd00f75816`. React Router explicitly records initial and SPA pageviews; automatic tracker pageviews are disabled to prevent duplicates. Successful expense create/update/delete, CSV import, group/profile/preferences, invitation, and emoji changes generate fixed-name events with aggregate counts. Local saves are counted once, not again during sync replay. CSV preview and failed import attempts are also recorded. Actions/errors occurring while the deferred script loads wait until DOM readiness; tracking is not persisted or retried across offline reloads.

Native Umami error tracking (v3.5+) records uncaught exceptions and unhandled rejections. API, sync, storage, authentication, CSV, service-worker, theme, and React error-boundary failures are explicitly reported. Errors contain generic messages, app-bundle stack locations, route templates, status codes and diagnostic request IDs, never raw messages or bodies. Cloudflare builds include the commit SHA as the error release label. No session replay or user identification is enabled. A before-send allowlist strips query strings, fragments, group IDs, invitation tokens, dynamic titles, arbitrary event data, expense details, CSV data and private error content. Tracking remains restricted to the canonical site and its production Pages domain and respects Do Not Track and Global Privacy Control. See `/privacy` for disclosures. If self-hosting, remove or replace the tracker configuration in `client/index.html`. Pageviews appear under pages/visits, action events under **Events**, and error reports under **Errors**; Umami ignores bot user agents even when `/api/send` returns HTTP 200. Deployment checks may record a `telemetry_check` event and an error labeled **Telemetry verification (not an application failure)** with source `diagnostic`; these are not real expense actions or app crashes.

## Security Notice

- Cloudflare-hosted deployments (the current public version) use encryption in transit (TLS) and encryption at rest for D1-managed data. See the Cloudflare documentation: https://developers.cloudflare.com/d1/reference/data-security/
- Self-hosted deployments do not encrypt data at rest by default.
- This project has not undergone an external third-party security audit. Do not use it for sensitive financial data.

## Live Demo

**Try it now:** [open-expense-splitter.loicba.me](https://open-expense-splitter.loicba.me)

Sign up with Auth0 and start tracking shared expenses right away. No credit card required. Ever.

## Quick Start

```bash
git clone https://github.com/loic294/open-expense-splitter.git
cd open-expense-splitter
cp .env.example .env
npm run dev
```

See **[Quick Start Wiki](https://github.com/loic294/open-expense-splitter/wiki/Quick-Start)** for detailed instructions.

## Deploy to Cloudflare

See [Set up Auth0](https://github.com/loic294/open-expense-splitter/wiki/Installation) for required environment variables.

| Service      | Deploy                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Backend**  | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/loic294/open-expense-splitter/tree/main/server) |
| **Frontend** | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/loic294/open-expense-splitter/tree/main/client) |

## Documentation

| Topic                     | Link                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Installation**          | [Set up Auth0](https://github.com/loic294/open-expense-splitter/wiki/Installation)                    |
| **Quick Start**           | [Get running in minutes](https://github.com/loic294/open-expense-splitter/wiki/Quick-Start)           |
| **Local Development**     | [Develop without Docker](https://github.com/loic294/open-expense-splitter/wiki/Local-Development)     |
| **Docker Deployment**     | [Deploy with Docker](https://github.com/loic294/open-expense-splitter/wiki/Docker-Deployment)         |
| **Cloudflare Deployment** | [Deploy to Cloudflare](https://github.com/loic294/open-expense-splitter/wiki/Cloudflare-Deployment)   |
| **Environment Variables** | [All env vars reference](https://github.com/loic294/open-expense-splitter/wiki/Environment-Variables) |
| **API Reference**         | [All endpoints](https://github.com/loic294/open-expense-splitter/wiki/API-Reference)                  |
| **Database Schema**       | [Data structure](https://github.com/loic294/open-expense-splitter/wiki/Database-Schema)               |
| **Architecture**          | [Tech stack & design](https://github.com/loic294/open-expense-splitter/wiki/Architecture)             |
| **Troubleshooting**       | [Common issues](https://github.com/loic294/open-expense-splitter/wiki/Troubleshooting)                |

## Tech Stack

- **Frontend**: React 18, Vite, TypeScript, Auth0
- **Backend**: Node.js, Hono, TypeScript, SQLite
- **Deployment**: Docker, Cloudflare Workers, Cloudflare Pages
- **Database**: SQLite (Docker) or D1 (Cloudflare)
- **Authentication**: Auth0

## License

[CC BY-NC 4.0](LICENSE) — Free for personal use. Commercial use requires explicit written permission from the author.
