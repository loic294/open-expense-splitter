---
description: Develop or self-host Open Expense Splitter with Cloudflare, Docker, or Node.js, configure Auth0, and connect AI assistants through MCP.
---

# Development

This section is for people who want to run the project, make changes, or connect an AI assistant. Commands are shown exactly as you should enter them.

The project has three parts: the **client** is the website people use, the **server** saves and shares their data, and **docs** is this VitePress site. Auth0 handles sign-in.

## Choose a starting point

To make changes, follow [Work locally](./local.md) and [Set up sign-in](./auth0.md).

To publish your own copy, choose one option:

| Option | Best fit |
| --- | --- |
| [Cloudflare](./deploy-cloudflare.md) | A hosted website and database without managing a server |
| [Docker from source](./deploy-docker.md) | Running the checked-out project in containers |
| [Published Docker images](./deploy-images.md) | Running the published containers without building them |
| [Node.js without Docker](./deploy-node.md) | Managing your own server and website hosting |

For AI assistants, start with [Set up MCP](./mcp.md), then [connect a client](./mcp-clients.md).

For theme validation, offline preference restoration, and telemetry, see [Appearance and analytics](./appearance-analytics.md). To edit the help site, see [Update these docs](./documentation.md).

## Keep changes safe

Never put passwords or secret keys in source files. Use local environment files or your host's secret settings.

Test the behavior you changed. For database changes, add a new numbered file in `server/migrations/`; never edit an existing migration. Back up data before changing a live deployment.

The project is licensed under [CC BY-NC 4.0](https://github.com/loic294/open-expense-splitter/blob/main/LICENSE); review the license before reuse.
