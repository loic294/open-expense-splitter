# Set up sign-in

Auth0 is the service that lets users sign in. A regular web app needs a **Single Page Application** in Auth0. MCP needs extra settings described in [Set up MCP](./mcp.md).

## Create the web application

1. Create or open your [Auth0 account](https://auth0.com).
2. Go to **Applications**, create an application, and choose **Single Page Application**.
3. Copy its **Domain** and **Client ID**.
4. Add `http://localhost:5173` to **Allowed Callback URLs**, **Allowed Logout URLs**, and **Allowed Web Origins** for local use.
5. For a published app, add its exact `https://` address to those lists too.
6. Save your changes and enable the sign-in methods you want users to use.

Use the domain without `https://`, such as `your-domain.auth0.com`.

## Put the settings in the project

The website uses `VITE_AUTH0_DOMAIN` and `VITE_AUTH0_CLIENT_ID`. The server uses `AUTH0_DOMAIN` and `AUTH0_CLIENT_ID` from the same application.

Only website-safe values may begin with `VITE_`: those values are visible to anyone using the website. Never put a client secret there.

For Docker, use the root `.env` file; Compose passes the settings to both services. For Cloudflare, use the repository settings on the [Cloudflare page](./deploy-cloudflare.md).

## If sign-in fails

Check the address you are actually opening against the allowed URLs. `localhost`, `127.0.0.1`, a preview address, and a custom domain are different addresses.

Restart local processes after changing environment files. Rebuild and redeploy a published website after changing its sign-in settings.

## Automatically grant expense permissions to email-code accounts

With Auth0 RBAC enabled, an email-code identity needs `expenses:read` and `expenses:write` on both the MCP and downstream APIs. Application grants alone do not give those permissions to the user.

The post-login Action source is [`server/auth0/email-expense-permissions.cjs`](https://github.com/loic294/open-expense-splitter/blob/main/server/auth0/email-expense-permissions.cjs). Deploy it as a Node 22 **Login / Post Login** Action and bind it to the login flow. Configure these Action secrets:

| Secret | Value |
| --- | --- |
| `MANAGEMENT_DOMAIN` | Your Auth0 tenant hostname |
| `MANAGEMENT_CLIENT_ID` | Dedicated provisioning application's client ID |
| `MANAGEMENT_CLIENT_SECRET` | That application's OAuth client secret |
| `MCP_AUDIENCE` | Exact MCP API identifier |
| `API_AUDIENCE` | Exact downstream API identifier |

Authorize the dedicated application only for `update:users` on the Auth0 Management API. Do not grant it machine access to either expense API. Keep its credentials in Auth0 Action secrets, never frontend variables or source control.

The Action assigns the four permissions on email-code login, then records `app_metadata.expense_permissions_version = 1`. Completed accounts avoid further provisioning calls; if permissions are intentionally removed, also reset this marker to provision them again. Other login connections are untouched. It does not override access-token scopes, application grants, consent, or ownership checks. Provisioning failures deny login with a safe error rather than issuing a success-shaped result.

Backfill existing identities on the `email` connection with those same permissions through the Management API; preserve all other permissions. Existing tokens require reauthorization to gain the permissions. This does not link passwordless identities to older accounts or migrate their expense data.
