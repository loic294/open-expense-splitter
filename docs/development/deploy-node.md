---
description: Build and deploy Open Expense Splitter on your own Node.js server without Docker.
---

# Deploy with Node.js, without Docker

This option is for a server you manage yourself. You need Node.js 20.19+ in the Node 20 release line, an HTTPS web server or reverse proxy, and a way to keep the backend process running.

## Build

Download and install the project as in [Work locally](./local.md). Set `client/.env.local` to your public Auth0 settings and the public backend address:

```dotenv
VITE_API_URL=https://api.example.com
VITE_AUTH0_DOMAIN=your-domain.auth0.com
VITE_AUTH0_CLIENT_ID=your-spa-client-id
```

Then build from the project root:

```sh
npm run build --workspace=client
npm run build --workspace=server
```

The client output is `client/dist`, including `client/dist/docs`. Publish the **whole** folder, not just the app's `index.html`.

## Start the backend

Set the server's Auth0 values, `PUBLIC_FRONTEND_URL`, and `APP_BASE_URL` in `server/.env`. From `server`, run:

```sh
node --env-file=.env dist/index.js
```

Use your host's process manager to restart this command after a crash or reboot. Keep `server/data/app.db` on persistent storage and back it up.

## Serve the website

Point your static web server at `client/dist`. App routes need to fall back to `/index.html`, but documentation routes must resolve to their own HTML files.

For Nginx, these location rules illustrate the distinction inside your site's existing HTTPS server block:

```nginx
root /srv/open-expense-splitter/client/dist;

location = /docs {
    return 301 /docs/;
}
location /docs/ {
    try_files $uri $uri.html $uri/ =404;
}
location / {
    try_files $uri $uri/ /index.html;
}
```

Replace the filesystem path. Configure your HTTPS certificate and backend proxy separately; these rules are not a complete web-server configuration.

## Check and update

Add the exact frontend address to [Auth0's allowed URLs](./auth0.md). Check sign-in, saving an expense, and reloading a nested Help page.

Rebuild after changing frontend settings or documentation. Restart the backend after changing its settings. Do not rely on `vite preview` as your production web server.
