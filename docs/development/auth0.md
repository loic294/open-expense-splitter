---
description: Configure Auth0 sign-in for your Open Expense Splitter instance, including application URLs and environment settings.
---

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

## Enable email-code sign-in

The website's **Login** link opens `/login`, with separate passkey, email-code, and Gmail choices. Email-code login explicitly selects Auth0's legacy passwordless `email` connection.

1. In **Authentication > Passwordless**, enable **Email** and configure one-time codes, not magic links, for New Universal Login.
2. In the Email connection's **Applications** tab, enable your Single Page Application.
3. Use **New Universal Login** and select **Identifier First** under **Authentication > Authentication Profile**.
4. Configure the sender and a production email provider under **Branding > Email Provider**. Auth0's built-in provider is for testing only.
5. Allow sign-ups on the Email connection if new users should be able to register.

Signed-out visitors to platform or group invite links can choose **Log in** or **Create account**. Both actions preserve the invite URL through Auth0 sign-in and return the visitor to review and explicitly accept the invite. With the email connection, first-time users create their account by verifying their email code; sign-ups must be enabled as described above.

Keep the existing database connection and users. Legacy email passwordless creates a separate identity even when the email matches a database account; it does not automatically link accounts. Before migrating existing users, securely link their identities with proof of ownership of both accounts, preserving the original database identity as primary. The app uses the token's `sub` to identify users, so an unlinked identity will not have access to the original expense data.

This connection provides email codes, not database passkeys. Explicitly selecting `email` also prompts for authentication rather than reusing an existing Auth0 SSO session. See [Passwordless with Universal Login](https://auth0.com/docs/authenticate/passwordless/passwordless-with-universal-login).

## Enable Gmail and passkeys

Enable the `google-oauth2` connection and the passkey-enabled database connection for the same SPA. Use your own production Google OAuth credentials rather than Auth0 development keys.

The default passkey connection name is `Username-Password-Authentication`; set `VITE_AUTH0_PASSKEY_CONNECTION` at build time if yours differs. Enable passkeys with the button/autofill UI and progressive enrollment on that database connection. Keep New Universal Login and Identifier First enabled. Do not pass `login_hint` to passkey authentication: Auth0 skips the identifier/passkey screen when that parameter is present.

Deploy [`server/auth0/login-methods.cjs`](https://github.com/loic294/open-expense-splitter/blob/main/server/auth0/login-methods.cjs) as a Node 22 **Login / Post Login** Action and append it to the existing login flow without removing other Actions. It adds a signed `https://open-expense-splitter.loicba.me/passkey-authenticated` claim only when Auth0 reports passkey authentication. Profile setup checks this claim before reporting a passkey as added; password-only authentication cannot satisfy it.

## Link login methods without moving expense data

**Profile > Login methods** uses Auth0's [user-initiated client-side linking](https://auth0.com/docs/manage-users/user-accounts/user-account-linking/user-initiated-account-linking-client-side-implementation). Account linking availability depends on your Auth0 plan.

The first popup reauthenticates the current account with `prompt=login`, `max_age=0`, and a delegated Management API token scoped only to `update:current_user_identities`. Its verified subject must match the app's current subject. A second, separately initiated popup authenticates the connection being added. Auth0 validates both proofs and the ID-token audience when linking with `link_with`. Separate memory-only SDK clients keep these temporary credentials out of the application's persisted session.

The new login's email address must be verified. No identity is selected or linked just because email addresses match. The existing app identity remains primary, including for Gmail-first accounts adding email codes or passkeys. If the secondary subject already has an application profile, linking stops to avoid stranding its expense data. This flow does not merge existing expense accounts, migrate identities automatically, or grant tenant-wide Management API access to the SPA.

## Enable online session renewal

Add the exact frontend origin to **Allowed Web Origins** and **Allowed Origins (CORS)**, in addition to the callback and logout lists. Enable the SPA's **Refresh Token** grant with rotating, expiring refresh tokens. The frontend requests offline access through `useRefreshTokens` and retains iframe fallback for sessions created before refresh tokens were enabled.

The authentication cookie's 30-day check window matches the public deployment's maximum refresh-token lifetime; idle and absolute token expiry still apply. The app checks the ID token's own expiry separately from the access-token cache, forces renewal when needed, and retries an API 401 only once. Silent Auth0 requests and API fetches have time limits. Failure offers sign-in recovery without clearing offline data. The service worker caches static app files, not authenticated API responses.

## Put the settings in the project

The website uses `VITE_AUTH0_DOMAIN` and `VITE_AUTH0_CLIENT_ID`. The server uses `AUTH0_DOMAIN` and `AUTH0_CLIENT_ID` from the same application.

Only website-safe values may begin with `VITE_`: those values are visible to anyone using the website. Never put a client secret there.

For Docker, use the root `.env` file; Compose passes the settings to both services. For Cloudflare, use the repository settings on the [Cloudflare page](./deploy-cloudflare.md).

## If sign-in fails

Check the address you are actually opening against the allowed URLs. `localhost`, `127.0.0.1`, a preview address, and a custom domain are different addresses.

If Auth0 reports that the `email` connection is unavailable or disabled, enable it for the SPA application as described above.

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
