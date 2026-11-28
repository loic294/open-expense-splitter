# Open Expense Splitter

A full-stack application for tracking and splitting spending across groups. Built with React + Vite on the frontend and Node.js + Hono on the backend, with SQLite for persistent data storage and Auth0 for user authentication. Supports deployment to Cloudflare Workers and D1 databases.

<img width="5088" height="3648" alt="image" src="https://github.com/user-attachments/assets/6395598f-fe26-4674-979f-283aeb211fb7" />

## Features

- 🔐 **User Authentication** - Secure login via Auth0
- 💾 **Persistent Data** - SQLite database with automatic persistence
- 📊 **Spending Tracking** - Track individual and batch spending
- 🔒 **Data Privacy** - Users can only view their own data
- 📱 **Responsive UI** - Hamburger navigation and editable expense cards on mobile; tables on desktop. Cards show name, amount/split, and date/currency, with other settings collapsed by default.
- 📥 **CSV Import** - Map columns and preview transactions before importing. Quote tags containing commas: `"Paris, Amsterdam", London` imports as two tags, `Paris, Amsterdam` and `London`. Inside a CSV cell, escape those quotes using CSV's doubled-quote format.
- 🚀 **Hot Reload** - Development with instant reload
- ☁️ **Serverless Ready** - Deploy to Cloudflare Workers + Pages
- **Offline PWA** - Install the app and edit expenses, profile, group details, currency, columns, and category/tag emojis offline. Changes are saved on the device and replayed on reconnect.

## Offline use

Sign in online once and wait for **Ready for offline use** before disconnecting. App files, group expenses, profile, and settings are stored locally. Previously loaded contacts and exchange rates are also available; uncached exchange rates require internet. Installation requires HTTPS (or localhost); on iOS, use Safari's **Add to Home Screen**.

Changes survive reloads and are replayed in order while the app is open, including after reconnecting or reopening it. If another device changed an item, syncing pauses: compare the versions and choose **Keep local changes** or **Use server version**. Rejected changes stay saved for retry. An expired Auth0 session requires signing in again before replay.

Invitations, membership changes, new groups, and CSV imports require internet. Sync pending changes before these operations. App updates wait until the local queue is empty.

Local data is account-scoped but is not encrypted by the app. Logging out disables offline access; it preserves unsynced changes for the same account's next sign-in. Clearing browser/site data deletes local copies and any unsynced changes. Avoid offline use on shared devices.

The production build bundles all styles and precaches app assets (no CSS CDN is needed). Use Node.js 20.19+ in the Node 20 release line for local workspace builds, matching the frontend Docker image and CI. Offline service workers are disabled in Vite development; test with `npm run build --workspace=client` and `npm run preview --workspace=client`. Deploy API migration `0004_offline_operations.sql` before the new frontend; Docker initializes the same table automatically.

Offline regression tests run with `npm test`. For production service-worker tests, install Chromium with `npx playwright install chromium`, then run `npm run test:pwa` (desktop and mobile, including real offline reloads).

## Appearance and analytics

The default light/dark themes use `#FFC700` primary actions with blue/teal secondary colors. **Profile > Appearance** offers all bundled DaisyUI themes, system appearance, a personal override for group themes, and custom theme CSS from the [DaisyUI generator](https://daisyui.com/theme-generator/). Paste the full `@plugin "daisyui/theme"` export: the editor removes its wrapper, metadata, unsupported properties, and surrounding page styles automatically, and normalizes quoted `color-scheme` values. Supported theme values are still validated; imports and URLs are never applied. Only the cleaned declarations are saved. Built-in choices save and preview immediately; custom CSS uses **Apply and save custom theme**.

Group owners choose a theme in **Group settings**. It applies only on that group's pages; **Follow personal theme** leaves each member's preference unchanged. Theme settings persist to the API and participate in offline sync. Apply migration `0005_add_theme_preferences.sql` before deploying the frontend (Docker initializes the same columns). Account-matched cached settings are restored by an inline, pre-render script in both Cloudflare HTML and the offline app shell, without preference cookies or personalized HTML caching.

Frontend Docker builds now use the repository root as their context (`docker build -f client/Dockerfile .`) so the browser and API share the same theme validation rules. Compose supplies that context and mounts the shared validator for development.

Umami uses the self-hosted instance at `https://analytics.loicbellemarealford.ca` and website ID `6b5a8a72-b180-4df8-9c2b-b4bd00f75816`. React Router explicitly records initial and SPA pageviews; automatic tracker pageviews are disabled to prevent duplicates. Successful expense create/update/delete, CSV import, group/profile/preferences, invitation, and emoji changes generate fixed-name events with aggregate counts. Local saves are counted once, not again during sync replay. CSV preview and failed import attempts are also recorded. Actions/errors occurring while the deferred script loads wait until DOM readiness; tracking is not persisted or retried across offline reloads.

Native Umami error tracking (v3.5+) records uncaught exceptions and unhandled rejections. API, sync, storage, authentication, CSV, service-worker, theme, and React error-boundary failures are explicitly reported. Errors contain generic messages, app-bundle stack locations, route templates, status codes and diagnostic request IDs, never raw messages or bodies. Cloudflare builds include the commit SHA as the error release label. No session replay or user identification is enabled. A before-send allowlist strips query strings, fragments, group IDs, invitation tokens, dynamic titles, arbitrary event data, expense details, CSV data and private error content. Tracking remains restricted to the canonical site and its production Pages domain and respects Do Not Track and Global Privacy Control. See `/privacy` for disclosures. If self-hosting, remove or replace the tracker configuration in `client/index.html`. Pageviews appear under pages/visits, action events under **Events**, and error reports under **Errors**; Umami ignores bot user agents even when `/api/send` returns HTTP 200. Deployment checks may record a `telemetry_check` event and an error labeled **Telemetry verification (not an application failure)** with source `diagnostic`; these are not real expense actions or app crashes.

## Security Notice

- Cloudflare-hosted deployments (the current public version) use encryption in transit (TLS) and encryption at rest for D1-managed data. See the Cloudflare documentation: https://developers.cloudflare.com/d1/reference/data-security/
- Self-hosted deployments do not encrypt data at rest by default.
- This project has not undergone an external third-party security audit. Do not use it for sensitive financial data.

## Live Demo

**Try it now:** [open-expense-splitter.loicba.me](https://open-expense-splitter.loicba.me)

Sign up with Auth0 and start tracking shared expenses right away. No credit card required. Ever.

## Quick Start

```bash
git clone https://github.com/loic294/open-expense-splitter.git
cd open-expense-splitter
cp .env.example .env
npm run dev
```

See **[Quick Start Wiki](https://github.com/loic294/open-expense-splitter/wiki/Quick-Start)** for detailed instructions.

## Deploy to Cloudflare

See [Set up Auth0](https://github.com/loic294/open-expense-splitter/wiki/Installation) for required environment variables.

| Service      | Deploy                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Backend**  | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/loic294/open-expense-splitter/tree/main/server) |
| **Frontend** | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/loic294/open-expense-splitter/tree/main/client) |

## Documentation

| Topic                     | Link                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Installation**          | [Set up Auth0](https://github.com/loic294/open-expense-splitter/wiki/Installation)                    |
| **Quick Start**           | [Get running in minutes](https://github.com/loic294/open-expense-splitter/wiki/Quick-Start)           |
| **Local Development**     | [Develop without Docker](https://github.com/loic294/open-expense-splitter/wiki/Local-Development)     |
| **Docker Deployment**     | [Deploy with Docker](https://github.com/loic294/open-expense-splitter/wiki/Docker-Deployment)         |
| **Cloudflare Deployment** | [Deploy to Cloudflare](https://github.com/loic294/open-expense-splitter/wiki/Cloudflare-Deployment)   |
| **Environment Variables** | [All env vars reference](https://github.com/loic294/open-expense-splitter/wiki/Environment-Variables) |
| **API Reference**         | [All endpoints](https://github.com/loic294/open-expense-splitter/wiki/API-Reference)                  |
| **Database Schema**       | [Data structure](https://github.com/loic294/open-expense-splitter/wiki/Database-Schema)               |
| **Architecture**          | [Tech stack & design](https://github.com/loic294/open-expense-splitter/wiki/Architecture)             |
| **Troubleshooting**       | [Common issues](https://github.com/loic294/open-expense-splitter/wiki/Troubleshooting)                |

## Tech Stack

- **Frontend**: React 18, Vite, TypeScript, Auth0
- **Backend**: Node.js, Hono, TypeScript, SQLite
- **Deployment**: Docker, Cloudflare Workers, Cloudflare Pages
- **Database**: SQLite (Docker) or D1 (Cloudflare)
- **Authentication**: Auth0

## License

[CC BY-NC 4.0](LICENSE) — Free for personal use. Commercial use requires explicit written permission from the author.
