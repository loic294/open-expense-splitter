---
description: Build and run your own Open Expense Splitter instance from source with Docker Compose and persistent database storage.
---

# Run Docker from source

Docker starts the website and server in separate containers. The checked-in Compose file is a development setup with live source updates, not a hardened production server.

## Start

Install Docker with Compose, then:

```sh
git clone https://github.com/loic294/open-expense-splitter.git
cd open-expense-splitter
cp .env.example .env
```

Edit `.env`:

```dotenv
AUTH0_DOMAIN=your-domain.auth0.com
AUTH0_CLIENT_ID=your-spa-client-id
PUBLIC_FRONTEND_URL=http://localhost:5173
APP_BASE_URL=http://localhost:5173
PUBLIC_BACKEND_URL=http://localhost:3000
```

Finish [Auth0 setup](./auth0.md), then run:

```sh
docker compose up --build
```

Open `http://localhost:5173`; help is at `http://localhost:5173/docs/`. The frontend image builds the documentation as part of its image build.

## Stop and update

```sh
docker compose down
git pull
docker compose up --build
```

The `db_data` volume keeps the database between restarts. **Do not use `down -v`** unless you intentionally want to delete that data.

Rebuild the frontend image after changing documentation. App source mounts update the app during development, but docs are built into the image.

## If you publish this setup

Put an HTTPS reverse proxy in front of the services, restrict access to internal ports, and set the public frontend/backend URLs to addresses users' browsers can reach. Add the frontend address to Auth0.

The frontend container runs Vite's development server. For a production static website instead, use the build-and-host steps in [Node.js without Docker](./deploy-node.md), or use [Cloudflare](./deploy-cloudflare.md).

Self-hosted database files are not encrypted by the app. Protect and back up the database volume. Stop the backend before taking a simple filesystem copy so you do not capture a partially written database.
