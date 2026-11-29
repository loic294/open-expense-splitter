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
