# Deploy to Cloudflare

Cloudflare hosts the website with **Pages**, runs the server with **Workers**, and stores data in **D1**. The repository's **Deploy to Cloudflare** workflow publishes these together.

## Before you start

You need a Cloudflare account, a GitHub copy of this repository, and [Auth0 settings](./auth0.md). To use your own domain, you also need permission to manage it.

## Create the database and website project

Install the project with `npm install`, sign in using `npx wrangler@4 login`, then run:

```sh
cd server
npx wrangler@4 d1 create open-expense-splitter
npx wrangler@4 pages project create open-expense-splitter --production-branch=main
```

Save the database ID shown by the first command.

## Add GitHub settings

Open your repository's **Settings > Secrets and variables > Actions**.

Under **Secrets**, add:

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | A Cloudflare token allowed to edit Workers, D1, and Pages |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID |
| `CF_D1_DATABASE_ID` | The database ID from the previous step |

Under **Variables**, add:

| Name | Value |
| --- | --- |
| `AUTH0_DOMAIN` | Your Auth0 domain |
| `AUTH0_CLIENT_ID` | Your Auth0 SPA client ID |
| `PUBLIC_FRONTEND_URL` | The published Pages or custom-domain address |
| `APP_BASE_URL` | The official address people use, without a trailing slash |

Use the official domain for `APP_BASE_URL`, not a temporary preview address: invitation links use it.

## Publish

Push your changes to `main`, or run **Deploy to Cloudflare** from GitHub's **Actions** tab.

The workflow applies new database migrations, publishes the API Worker, builds the client **and these docs**, then publishes the Pages files and forwarding function.

If using your own domain, add it under the Pages project's **Custom domains** and follow Cloudflare's instructions. Add that address to Auth0's allowed URLs.

## Check the result

Open your website, sign in, and check `/api/health`. Open `/docs/`, follow a Help link, and reload that page directly.

For this project's hosted site, documentation is at [open-expense-splitter.loicba.me/docs/](https://open-expense-splitter.loicba.me/docs/).

The API stays at `/api/*`; Pages forwards those requests through the `BACKEND_API` binding in `client/wrangler.toml`. Documentation is static and does not need sign-in.

## Updates and backups

New commits to `main` deploy automatically. Review the workflow result before assuming an update is live. Back up D1 before significant data changes.

MCP is optional. Configure its additional variables and secret only after completing [Set up MCP](./mcp.md).
