---
description: Deploy Open Expense Splitter with Cloudflare Workers, Pages and D1, configure custom domains, and publish the website and docs.
---

# Deploy to Cloudflare

Cloudflare hosts the expense app with **Pages**, runs the API with **Workers**, and stores data in **D1**. Separate **Workers Static Assets** deployments serve the promotional website and documentation. The repository's **Deploy to Cloudflare** workflow manages these deployments.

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
| `DOCS_BASE_URL` | Optional standalone docs origin; leave unset until it is live |
| `PUBLISH_PUBLIC_SITES` | Set to `true` to publish the marketing and standalone docs Workers |

Use the official domain for `APP_BASE_URL`, not a temporary preview address: invitation links use it.

## Publish

Push your changes to `main`, or run **Deploy to Cloudflare** from GitHub's **Actions** tab.

The workflow applies new database migrations, publishes the API Worker, builds the client **and these docs**, then publishes the Pages files and forwarding function.

If using your own domain, add it under the Pages project's **Custom domains** and follow Cloudflare's instructions. Add that address to Auth0's allowed URLs.

## Check the result

Open your website, sign in, and check `/api/health`. Open `/docs/`, follow a Help link, and reload that page directly.

After the domain cutover, open [the app](https://app.openexpensesplitter.com), [the promotional website](https://openexpensesplitter.com), and [the documentation](https://docs.openexpensesplitter.com). Before cutover, the existing `/docs/` build stays available.

The API stays at `/api/*`; Pages forwards those requests through the `BACKEND_API` binding in `client/wrangler.toml`. Documentation is static and does not need sign-in.

### API routing

Pages Functions forward `/api/*` and OAuth protected-resource discovery to the API Worker through the service binding. They preserve the original public URL, authentication headers, request body, response status, and OAuth challenges. Other pages and assets remain static. Cloudflare frontend builds use same-origin requests rather than embedding the `workers.dev` URL.

The promotional and standalone documentation sites use separate Workers Static Assets deployments. They do not receive app authentication tokens or proxy API requests. The existing MCP URL and Auth0 API audience stay unchanged during the domain migration.

Local and Docker deployments still use their configured backend URL, such as `http://localhost:3000`. The direct Worker URL remains available for diagnostics.

## Updates and backups

New commits to `main` deploy automatically. Review the workflow result before assuming an update is live. Back up D1 before significant data changes.

Apply `0004_offline_operations.sql` before deploying the offline-capable frontend and `0005_add_theme_preferences.sql` before deploying theme preferences. The workflow applies these migrations automatically; Docker initializes the equivalent table and columns.

MCP is optional. Configure its additional variables and secret only after completing [Set up MCP](./mcp.md).

## Move the hosted sites to the new domains

The prepared layout is:

| Host | Cloudflare project | Build output |
| --- | --- | --- |
| `openexpensesplitter.com` | Worker `open-expense-splitter-website` | `website/dist` |
| `app.openexpensesplitter.com` | Existing Pages project `open-expense-splitter` | `client/dist` |
| `docs.openexpensesplitter.com` | Worker `open-expense-splitter-docs` | `docs/.vitepress/dist` |

The website and docs Workers declare their custom domains in `website/wrangler.jsonc` and `docs/wrangler.jsonc`. The website also declares `www.openexpensesplitter.com`; its Worker permanently redirects HTTP and `www` requests to `https://openexpensesplitter.com`, preserving the path and query. Local previews are not redirected. Their deployment requires the zone to be active in the deployment account and token permissions for Workers custom domains/DNS as well as the existing deployments. Check for conflicting DNS records before enabling publication.

Use this order so neither sign-in nor offline work is stranded:

1. Add `app.openexpensesplitter.com` to the existing Pages project's **Custom domains**. Wait for TLS and `/api/health` to work.
2. In the existing Auth0 SPA application's settings, add `https://app.openexpensesplitter.com` to **Allowed Callback URLs**, **Allowed Logout URLs**, and **Allowed Web Origins**. Keep the old address in all three lists. Also add the origin to **Allowed Origins (CORS)** if that field is configured for this application.
3. Keep the same Auth0 tenant, SPA client, downstream API audience, D1 database, and API Worker. Verify sign-in, existing groups, a saved change, invitation acceptance, and the installed/offline experience on the new app origin.
4. Set `PUBLISH_PUBLIC_SITES=true` and run the deployment workflow. Check all marketing routes, docs search, screenshots, and a directly loaded `.html` docs page on their custom domains.
5. Set `APP_BASE_URL` and `PUBLIC_FRONTEND_URL` to `https://app.openexpensesplitter.com`, and `DOCS_BASE_URL` to `https://docs.openexpensesplitter.com`; redeploy. This updates invitations/CORS, app Help links, and legacy docs redirects. It also makes the app domain use the compact login screen instead of the legacy promotional screen.
6. Recheck sign-in, sign-out, invitations, API forwarding, and `/docs/help/getting-started.html?from=migration` on the old address. The latter must redirect to the standalone guide, retaining the query.

**Do not blanket-replace the old hostname in OAuth configuration.** `MCP_SERVER_URL`, `AUTH0_API_AUDIENCE`, connector resource identifiers, and the signed passkey-claim namespace are stable identities, not ordinary website links. Leave them unchanged in this migration and keep the old MCP endpoint reachable. A later MCP identity migration needs its own Auth0 and connector rollout.

### Protect offline changes

Local browser storage and installed service workers belong to an origin. They cannot move to another hostname, even though server-side accounts and synced expenses stay the same.

The old origin must keep serving the app, not an automatic redirect. Once `APP_BASE_URL` changes, it displays a migration notice; signed-in users with a pending queue, an unloaded offline account, or a sync error cannot use its migration link. Users still need to sign in and finish syncing **every account on every old device** before switching. Reinstall the PWA from the new origin and wait for offline readiness there. Do not clear the old site's data until all changes are verified on the server.

To roll back the website links without changing data, restore the previous `APP_BASE_URL` and `PUBLIC_FRONTEND_URL`, unset `DOCS_BASE_URL` to return to embedded Help, and redeploy. Do not delete the old origin, database, or custom domains as part of this rollback.
