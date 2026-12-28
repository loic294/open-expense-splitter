---
description: Connect compatible AI assistants to Open Expense Splitter through MCP using client-specific OAuth setup and approved account permissions.
---

# Connect an AI assistant

Complete [Set up MCP](./mcp.md) first. Each client needs its **own** Auth0 application, and each person signs in with their own expense account.

The hosted MCP address is `https://open-expense-splitter.loicba.me/api/mcp`.

Never enter the MCP server's linked-application secret in an assistant. A web client's own client secret is different. Native clients use a public client ID and no secret.

Web connectors use their client-specific ID and secret; native clients use Authorization Code with PKCE. Never supply a bearer header or machine-to-machine grant. If a client cannot show its callback until the server is live, defer its registration, deploy the server, then return to the client.

## Guided setup wizard

Stage 4 of the guided setup wizard creates or reuses connector applications after your confirmation, configures callbacks and refresh tokens, enables selected existing login connections, and grants user-delegated MCP access.

It displays client IDs and saves confidential clients' secrets directly to your private `.env`, for example `CHATGPT_CLIENT_ID` and `CHATGPT_CLIENT_SECRET`, with optional clipboard copying. These are Auth0 application credentials, not personal API tokens. Tenant settings, API definitions, and user-role assignment are separate steps; connector sign-in and consent remain manual.

Replace the wizard in the same directory and rerun it to retain saved progress and credentials.

## Claude

1. Open **Customize > Connectors** and choose **Add custom connector**.
2. Name it **Expense Splitter**, enter the MCP address, and select sign-in rather than **No sign in**.
3. Choose **Use your own OAuth client** and enter the Claude-specific client ID and, if needed, its client secret.
4. Register `https://claude.ai/api/mcp/auth_callback` as that application's exact Auth0 callback.
5. Add and connect the connector, then sign in and approve access.
6. Enable Expense Splitter from the connectors menu in a new chat.

Choose **Sign in now** or **Sign in when needed**, not **No sign in**, and use your own OAuth client rather than automatic registration.

For Team/Enterprise, an authorized owner creates the connector under **Organization settings > Connectors > Add > Custom > Web**; members connect individually under Customize. Free accounts are limited to one custom connector. The endpoint must be publicly reachable on HTTPS port 443, even with Claude Desktop or mobile.

See [Claude's connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) and [OAuth client choices](https://claude.com/docs/connectors/custom/add-unlisted).

## ChatGPT

Open **Plugins**, choose **Add custom MCP server**, enter the address, and choose **OAuth** with the ChatGPT-specific client ID and secret.

Copy the exact redirect address shown by the connection into Auth0 before completing sign-in. Depending on discovery, this can be `https://chatgpt.com/connector_platform_oauth_redirect` or a connection-specific address; do not guess.

The shared redirect requires advertised RFC 9207 issuer-response support; the wizard checks discovery before suggesting it. OpenAI documents static credentials but not their exact current field labels. Do not substitute automatic registration or **No authentication**.

Create and install the plugin, then select it with **@** in a conversation. Refresh the connection after changing server tools.

Full read/write setup needs an eligible Business/Enterprise/Edu workspace and creation permissions; do not assume Pro supports this write flow. Availability depends on account and workspace policies. See [OpenAI's setup guide](https://developers.openai.com/api/docs/guides/custom-mcp-server), [connection steps](https://developers.openai.com/plugins/deploy/connect-chatgpt), and [OAuth redirect selection](https://developers.openai.com/plugins/build/auth.md).

## Gemini CLI

Create a public Auth0 Native application with no client secret, PKCE, and refresh-token support. Register the exact callback `http://localhost:8765/oauth/callback` for this example.

Use token-endpoint authentication **None**. Port 8765 is this configuration's chosen fixed port, not Gemini's default random port. Auth0 API **Allow Offline Access** and the `offline_access` scope are required for refresh tokens; the CLI refreshes available tokens automatically.

Merge this into `~/.gemini/settings.json`, keeping your other settings:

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

Run Gemini locally with a browser, use its `/mcp auth expenses` command, and complete sign-in. The same command reauthenticates when needed. Inspect `/mcp`, then ask it to use `get_profile` and list your groups. Do not add a `clientSecret` or bearer header.

See [Gemini CLI's MCP guide](https://geminicli.com/docs/tools/mcp-server/).

## Gemini web and mobile

In Gemini's **Settings > Connected Apps**, look for **Custom apps**. Enter the MCP address and the Gemini-specific client credentials under the advanced settings if available.

Obtain the **exact full callback URL** from the connection flow and register it in Auth0. Do not enter Google's example wildcard patterns as Auth0 callbacks.

If **Connected Apps** is absent, look under **Personal Intelligence > Connected Apps**. Expand **Advanced features > Show more** for **Client ID** and **Client Secret**. Google's example callback patterns `oauth-redirect.googleusercontent.com/r/*` and `/a/*` are not exact Auth0 callbacks.

Requires a personal US Google account, age 18+, English, and Gemini History enabled; work/school accounts are not currently eligible. Google's web flow also requires `registration_endpoint` in authorization-server discovery. The wizard defers Gemini web if it is absent rather than enabling public dynamic registration automatically; Gemini CLI does not have this additional requirement.

If the required fields or callback are unavailable, leave this client unconnected rather than bypassing sign-in. Verify the actual web flow before claiming compatibility. A web-created connection can be used on mobile; explicitly approve writes. Under **More details**, choose **Disconnect** before reauthorization or **Remove app** to remove it.

See [Google's eligibility guide](https://support.google.com/gemini/answer/17209137?hl=en) and [OAuth requirements](https://developers.google.com/connected-apps/mcp/oauth).

## GitHub Copilot

For VS Code's connected-editor flow, add an **HTTP** MCP server named `expenses` in **Chat: Open Customizations > MCP Servers**. Use the MCP address and a public Auth0 Native client.

Choose the **Copilot** session target, then **User > Add Server (+) > HTTP** and **Global > Copilot Global**. Review the trust prompt. Complete the authentication prompt or use **Authenticate** in the server's session actions when offered, then verify a real tool call.

For that VS Code flow, Auth0 callbacks are `http://127.0.0.1:33418` and `https://vscode.dev/redirect`. They are **not** confirmed standalone CLI or desktop callbacks.

The native Copilot configuration in `~/.copilot/mcp-config.json` is:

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

Preserve other servers. In the desktop app, use **Customize > Installed** and **Sign in** for the server when offered. In standalone CLI/app flows, obtain the actual callback before registering it; shared configuration alone does not prove that sign-in works.

Do not use the deprecated `.vscode/mcp.json` nested `oauth` format for this native destination. In CLI, open `/mcp` and select **expenses**; in desktop, add a custom server through **Customize > MCP** if the CLI-configured entry is not already available.

Standalone CLI/app docs do not publish a fixed MCP OAuth callback or universal authentication command. Obtain the actual `redirect_uri`; do not assume Auth0 accepts arbitrary loopback ports. Keep standalone support pending if reliable callback registration is unavailable.

GitHub Copilot cloud agent and code review do not support this remote OAuth setup. There is no API-key workaround.

Microsoft 365 Copilot, Copilot Studio, and consumer Microsoft Copilot are different products and are not configured by these steps.

See [VS Code setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers) and [Copilot's native configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration.md).

## Check your connection

Ask the assistant to use `get_profile`, then `list_groups`. Confirm it returns your account and expected groups.

Before a write, ask it to describe the exact group, amount, payer, and split. Review the result in the app. If writing is unavailable, reconnect with write permission instead of providing a token manually.

For each connection, verify sign-in and consent, `get_profile`, `list_groups`, a disposable approved read/write operation, and token refresh. Client token-endpoint authentication details and refresh-scope requests vary; the platform docs do not establish universal `client_secret_post`/`client_secret_basic` behavior. Local server protocol/OBO tests do not certify every client.
