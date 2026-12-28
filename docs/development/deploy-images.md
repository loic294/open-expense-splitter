---
description: Run Open Expense Splitter using published Docker images instead of building the application from source.
---

# Run published Docker images

The project publishes frontend and server images to GitHub Container Registry. This option avoids building them yourself.

The frontend image runs the same Vite development server as the source-based Docker setup. Do not mistake it for a production static web server.

## Create a Compose file

In a new folder, save this as `docker-compose.yml`:

```yaml
services:
  frontend:
    image: ghcr.io/loic294/open-expense-splitter-client:latest
    ports:
      - "5173:5173"
    environment:
      VITE_PUBLIC_BACKEND_URL: ${PUBLIC_BACKEND_URL:-http://localhost:3000}
      VITE_AUTH0_DOMAIN: ${AUTH0_DOMAIN}
      VITE_AUTH0_CLIENT_ID: ${AUTH0_CLIENT_ID}
    depends_on:
      - backend
  backend:
    image: ghcr.io/loic294/open-expense-splitter-server:latest
    ports:
      - "3000:3000"
    env_file: .env
    environment:
      NODE_ENV: production
      PORT: 3000
    volumes:
      - db_data:/app/data
volumes:
  db_data:
```

Create `.env` beside it:

```dotenv
AUTH0_DOMAIN=your-domain.auth0.com
AUTH0_CLIENT_ID=your-spa-client-id
PUBLIC_FRONTEND_URL=http://localhost:5173
APP_BASE_URL=http://localhost:5173
PUBLIC_BACKEND_URL=http://localhost:3000
```

## Start and check

```sh
docker compose pull
docker compose up -d
docker compose logs
```

Open `http://localhost:5173` and `/docs/`. Complete [Auth0 setup](./auth0.md) first.

For access from other computers, replace `localhost` with reachable addresses. For a public deployment, use HTTPS and the precautions on the [Docker from source page](./deploy-docker.md).

## Update

```sh
docker compose pull
docker compose up -d
```

For repeatable deployments, use a published commit tag instead of `latest`. Keep the frontend and server on the same release and back up the database volume before updating.

Stopping with `docker compose down` preserves the volume; adding `-v` deletes it.
