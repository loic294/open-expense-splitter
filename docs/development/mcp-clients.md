---
description: Connect compatible AI assistants to Open Expense Splitter through MCP using client-specific OAuth setup and approved account permissions.
---

# Connect an AI assistant

Complete [Set up MCP](./mcp.md) first. Each client needs its **own** Auth0 application, and each person signs in with their own expense account.

The hosted MCP address is `https://open-expense-splitter.loicba.me/api/mcp`.

Never enter the MCP server's linked-application secret in an assistant. A web client's own client secret is different. Native clients use a public client ID and no secret.

## Claude

1. Open **Customize > Connectors** and choose **Add custom connector**.
2. Name it **Expense Splitter**, enter the MCP address, and select sign-in rather than **No sign in**.
3. Choose **Use your own OAuth client** and enter the Claude-specific client ID and, if needed, its client secret.
4. Register `https://claude.ai/api/mcp/auth_callback` as that application's exact Auth0 callback.
5. Add and connect the connector, then sign in and approve access.
6. Enable Expense Splitter from the connectors menu in a new chat.

An organization may need its owner to add the connector first. See [Claude's connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

## ChatGPT

Open **Plugins**, choose **Add custom MCP server**, enter the address, and choose **OAuth** with the ChatGPT-specific client ID and secret.

Copy the exact redirect address shown by the connection into Auth0 before completing sign-in. Depending on discovery, this can be `https://chatgpt.com/connector_platform_oauth_redirect` or a connection-specific address; do not guess.

Create and install the plugin, then select it with **@** in a conversation. Refresh the connection after changing server tools.

Full read/write setup needs an eligible workspace and creation permissions; availability depends on account and workspace policies. See [OpenAI's setup guide](https://developers.openai.com/api/docs/guides/custom-mcp-server).

## Gemini CLI

Create a public Auth0 Native application with no client secret, PKCE, and refresh-token support. Register the exact callback `http://localhost:8765/oauth/callback` for this example.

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

Run Gemini locally, use its `/mcp auth expenses` command, and complete sign-in. Inspect `/mcp`, then ask it to list your groups.

See [Gemini CLI's MCP guide](https://geminicli.com/docs/tools/mcp-server/).

## Gemini web and mobile

In Gemini's **Settings > Connected Apps**, look for **Custom apps**. Enter the MCP address and the Gemini-specific client credentials under the advanced settings if available.

Obtain the **exact full callback URL** from the connection flow and register it in Auth0. Do not enter Google's example wildcard patterns as Auth0 callbacks.

Availability is restricted by Google's account, region, age, language, and history requirements. Google's web flow also requires registration discovery that your Auth0 tenant may not provide. If the required fields or callback are unavailable, leave this client unconnected rather than bypassing sign-in.

See [Google's eligibility guide](https://support.google.com/gemini/answer/17209137?hl=en) and [OAuth requirements](https://developers.google.com/connected-apps/mcp/oauth).

## GitHub Copilot

For VS Code's connected-editor flow, add an **HTTP** MCP server named `expenses` in **Chat: Open Customizations > MCP Servers**. Use the MCP address and a public Auth0 Native client.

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

GitHub Copilot cloud agent and code review do not support this remote OAuth setup. There is no API-key workaround.

See [VS Code setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers) and [Copilot's native configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration.md).

## Check your connection

Ask the assistant to use `get_profile`, then `list_groups`. Confirm it returns your account and expected groups.

Before a write, ask it to describe the exact group, amount, payer, and split. Review the result in the app. If writing is unavailable, reconnect with write permission instead of providing a token manually.
