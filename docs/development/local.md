---
description: Set up a local Open Expense Splitter development environment and run the frontend, backend, and documentation.
---

# Work locally

You need Git and Node.js 20.19 or later in the Node 20 release line. You also need [Auth0 sign-in settings](./auth0.md). Docker is optional.

## Download and install

```sh
git clone https://github.com/loic294/open-expense-splitter.git
cd open-expense-splitter
npm install
cp client/.env.example client/.env.local
cp server/.env.example server/.env
```

Edit `client/.env.local`:

```dotenv
VITE_API_URL=http://localhost:3000
VITE_AUTH0_DOMAIN=your-domain.auth0.com
VITE_AUTH0_CLIENT_ID=your-spa-client-id
```

Edit `server/.env` with your Auth0 domain and SPA client ID. Set `PUBLIC_FRONTEND_URL` and `APP_BASE_URL` to `http://localhost:5173`.

## Start the server

The server does not load `server/.env` automatically. In one terminal, run:

```sh
cd server
node --env-file=.env --import tsx src/index.ts
```

Leave that terminal open. The server runs at `http://localhost:3000` and stores its local database in `server/data/app.db`.

## Start the website

In another terminal, from the project root:

```sh
npm run dev --workspace=client
```

Open `http://localhost:5173`. Changes to the website appear as you edit.

For the server's watch mode on macOS/Linux, load the environment first:

```sh
cd server
set -a
. ./.env
set +a
npm run dev
```

Only load an environment file you trust.

## Work on these docs

```sh
npm run docs:dev
```

Open the `/docs/` address printed in the terminal. This runs documentation separately; see [Update these docs](./documentation.md).

## Check a change

```sh
npm test
npm run build --workspace=server
npm run build --workspace=client
```

The client build also builds the documentation. To check production-style pages, run `npm run preview --workspace=client` and open its `/docs/` path.

For offline-app checks:

```sh
npx playwright install chromium
npm run test:pwa
```

The app's offline mode is disabled during normal development; it needs a production build.

The production build bundles all styles and precaches app assets without a CSS CDN. `npm test` includes offline regression tests; `npm run test:pwa` covers production service workers on desktop and mobile, including real offline reloads.

## Work on the promotional website

The `website/` workspace is an Astro static site with native Web Components for the interactive demonstration. Fonts and optimized app screenshots are served locally.

```sh
npm run website:dev
npm run website:build
npm run test:website
```

These commands preview the site, check and build it, and check desktop/mobile navigation and interactions respectively. Pricing distinguishes free hosted access today from always-free self-hosted software, subject to the non-commercial license and your own infrastructure costs.

## Use Docker instead

Follow [Docker from source](./deploy-docker.md). `npm run dev` at the project root starts Docker Compose, not the local Node.js processes.
