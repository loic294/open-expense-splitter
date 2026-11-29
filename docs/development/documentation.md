# Update these docs

These pages use [VitePress](https://vitepress.dev/). Each page is a Markdown file under `docs/help` or `docs/development`.

## Preview a change

From the project root:

```sh
npm install
npm run docs:dev
```

Open the `/docs/` address shown in the terminal. Edit a page and the preview updates.

Keep sentences short, explain unfamiliar words, and use the same button names as the app. Add navigation entries in `docs/.vitepress/config.ts` when adding a page.

## Build and publish

```sh
npm run docs:build
```

The output goes to `client/public/docs` and is not committed. A client build runs this first and copies the result into `client/dist/docs`.

The Cloudflare deployment builds the client, so it publishes the documentation at `/docs/` alongside the app. The frontend Docker image also builds and includes the docs. Documentation changes require rebuilding that image.

VitePress uses `.html` page URLs for compatibility with static hosting. Keep `/docs` redirected to `/docs/`, and never rewrite documentation requests to the React app's `index.html`.

## Update screenshots

The screenshots are captured from the real production-built app with fictional data in a browser-only sample account. No live account, Auth0 changes, or real expenses are needed.

```sh
npx playwright install chromium
npm run docs:screenshots
```

The capture script lives in `tests/docs-screenshots.spec.ts`. It writes PNG files to `docs/public/screenshots`. Review them before committing.

To check the built site's pages, search, links, and mobile layout:

```sh
npm run test:docs
```

The app's offline service worker does not cache the documentation or replace documentation pages with the app.
