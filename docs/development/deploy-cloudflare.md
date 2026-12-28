---
description: Deploy Open Expense Splitter with Cloudflare Workers, Pages and D1, configure custom domains, and publish the website and docs.
---

# Deploy to Cloudflare

Cloudflare hosts the expense app with **Pages**, runs the API with **Workers**, and stores data in **D1**. Separate **Workers Static Assets** deployments serve the promotional website and documentation. Three independent GitHub Actions workflows manage publication.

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

Merge or push your changes to `main`, or manually run the relevant workflow from GitHub's **Actions** tab. Pull requests run the matching checks without deploying.

| Workflow | Automatic triggers | Publication |
| --- | --- | --- |
| **Deploy app** (`deploy-app.yml`) | `client/`, `server/`, app tests, or its workflow | Checks the app, applies migrations, publishes the API, then publishes Pages |
| **Deploy website** (`deploy-website.yml`) | `website/`, website tests, its workflow, or the shared logo/screenshots | Checks and publishes the promotional site only |
| **Deploy docs** (`deploy-docs.yml`) | `docs/`, docs tests, or its workflow | Checks and publishes standalone docs only |

Root package manifests trigger all three because dependencies are shared. Screenshot updates under `docs/public/screenshots/` also rebuild the website that imports them. Each workflow has its own concurrency group, so unrelated sites can deploy independently. Manual publication is restricted to `main`. The app build retains embedded docs for legacy/self-hosted installations, but docs-only content changes do not redeploy the hosted app.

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

Relevant commits to `main` deploy automatically through the path filters above. Review the relevant workflow result before assuming an update is live. Back up D1 before significant data changes.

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
2. In the existing Auth0 SPA application's settings, add `https://app.openexpensesplitter.com` to **Allowed Callback URLs**, **Allowed Logout URLs**, and **Allowed Web Origins**. Add `https://openexpensesplitter.com` to **Allowed Logout URLs** as well: the hosted app returns there after online logout. Keep the old address in all three lists. Also add the app origin to **Allowed Origins (CORS)** if that field is configured for this application.
3. Keep the same Auth0 tenant, SPA client, downstream API audience, D1 database, and API Worker. Verify sign-in, existing groups, a saved change, invitation acceptance, and the installed/offline experience on the new app origin.
4. Set `PUBLISH_PUBLIC_SITES=true` and run **Deploy website** and **Deploy docs**. Check all marketing routes, docs search, screenshots, and a directly loaded `.html` docs page on their custom domains.
5. Set `APP_BASE_URL` and `PUBLIC_FRONTEND_URL` to `https://app.openexpensesplitter.com`, and `DOCS_BASE_URL` to `https://docs.openexpensesplitter.com`; run **Deploy app**. This updates invitations/CORS, app Help links, legacy docs redirects, and the post-logout website destination. It also makes the app domain open the dedicated login page when signed out.
6. Recheck sign-in, sign-out, invitations, API forwarding, and `/docs/help/getting-started.html?from=migration` on the new app address. The latter must redirect to the standalone guide, retaining the query. Every website path on `open-expense-splitter.loicba.me` now returns a permanent (301) redirect to `https://openexpensesplitter.com/`, without forwarding paths or query strings.

**Do not blanket-replace the old hostname in OAuth configuration.** `MCP_SERVER_URL`, `AUTH0_API_AUDIENCE`, connector resource identifiers, and the signed passkey-claim namespace are stable identities, not ordinary website links. Leave them unchanged in this migration and keep the old MCP endpoint reachable. A later MCP identity migration needs its own Auth0 and connector rollout.

### Retired origin and offline changes

Local browser storage and installed service workers belong to an origin. They cannot move to another hostname, even though server-side accounts and synced expenses stay the same.

The old website has been retired in favor of the promotional homepage. Its `/api` and `/api/*` endpoints and OAuth protected-resource discovery paths remain available for existing MCP clients; do not remove its custom domain. The redirect takes precedence over embedded documentation routes on this hostname only.

Previously installed service workers may still show a cached copy of the old app. Unsynced changes are not transferred by the redirect, and online access to the old app for recovery is no longer provided. Do not clear old browser data if it contains unverified changes. Reinstall the PWA from the new app origin and wait for offline readiness there.

To restore online access to the old app for recovery, remove the legacy-host redirect in `client/functions/_middleware.ts` and redeploy. Changing `APP_BASE_URL` alone does not disable this redirect, and browsers may retain a cached permanent redirect. Do not delete the old origin, database, or custom domains as part of a rollback.
