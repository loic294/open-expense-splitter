---
description: Preview, build, and publish the Open Expense Splitter documentation and update the app screenshots used across the public sites.
---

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

The frontend Docker image also builds and includes the docs. Documentation changes require rebuilding that image.

For the independent documentation domain:

```sh
DOCS_STANDALONE=true npm run docs:build
```

This uses `/` as the base and writes to `docs/.vitepress/dist`. The optional documentation deployment job publishes that directory to `docs.openexpensesplitter.com` with Workers Static Assets. The default embedded build is unchanged. Set `DOCS_BASE_URL=https://docs.openexpensesplitter.com` in GitHub Actions only after the standalone site works; app Help links then use that origin and legacy `/docs/*` requests redirect there, preserving page paths and queries.

VitePress uses `.html` page URLs for compatibility with static hosting. Keep `/docs` redirected to `/docs/`, and never rewrite documentation requests to the React app's `index.html`.

The standalone Worker's `_redirects` explicitly serves `/` and `/development/` from their directory index files while preserving `.html` guide URLs. Standalone browser checks use Wrangler's local Workers runtime so routing changes are checked against the deployment configuration, not just VitePress's preview server.

Every guide has a frontmatter `description` for search snippets. Both embedded and standalone builds declare canonical URLs on `https://docs.openexpensesplitter.com` to avoid competing copies. Only the standalone build generates `sitemap.xml`; its `robots.txt` advertises that sitemap. Keep descriptions accurate when updating a guide.

The promotional website is a separate Astro workspace under `website/`. Its navigation links to these docs, and its screenshot stories import the same source PNGs described below. It does not duplicate the documentation build.

Its layout supplies canonical URLs, social preview metadata, and structured data for the site, application, and breadcrumbs. Titles describe each page's purpose without changing its visible headline. The preview image uses a real app screenshot with fictional expenses; pricing metadata must continue to distinguish free hosted access today from a permanent pricing promise.

## Search engine submission

After deployment, verify the `openexpensesplitter.com` Domain property in Google Search Console using its DNS verification record. Submit `https://openexpensesplitter.com/sitemap-index.xml` and `https://docs.openexpensesplitter.com/sitemap.xml`, then inspect the homepage and key landing pages. Verify the sites in Bing Webmaster Tools and submit the same sitemaps there. Submission does not guarantee indexing or ranking.

Public content allows crawlers, including AI search crawlers. Search visibility does not require allowing model training; review crawler policies separately before changing bot-protection settings. Never expose private groups or expense records for indexing.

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

## Shared logo

The approved logo source is `client/src/assets/OpenExpenseSplitterLogo.svg`. Its Bricolage Grotesque ExtraBold currency symbols are outlined paths, so the SVG needs no external fonts or images. Keep the grey depth, golden-yellow face and diagonal split line; do not add a background or ground shadow.

When updating the artwork, copy the same SVG to `docs/public/logo.svg` and `client/public/favicon.svg`, and regenerate the existing PNG logo, favicon, Apple touch icon and PWA icons from it. Keep the Apple touch icon on a white background. The separate `pwa-maskable-512x512.png` has a white background and extra padding to keep all artwork inside the central 80% safe-zone circle.
