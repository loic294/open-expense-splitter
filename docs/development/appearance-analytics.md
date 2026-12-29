---
description: Understand Open Expense Splitter theme implementation, usage analytics, privacy safeguards, and error diagnostics.
---

# Appearance and analytics

For user-facing theme instructions, see [Profile, contacts & appearance](../help/profile.md). For privacy disclosures, see [Security & your data](../help/security.md) and the app's [Privacy Policy](https://app.openexpensesplitter.com/privacy).

## Theme implementation

The default light/dark themes use `#FFC700` primary actions with blue/teal secondary colors. The profile picker offers all bundled DaisyUI themes, system appearance, a personal override for group themes, and custom theme CSS.

The custom theme editor accepts the full `@plugin "daisyui/theme"` export. It removes the wrapper, metadata, unsupported properties, and surrounding page styles, and normalizes quoted `color-scheme` values. Supported values are still validated; imports and URLs are never applied. Only cleaned declarations are saved.

Theme settings persist to the API and participate in offline sync. Apply migration `0005_add_theme_preferences.sql` before deploying the frontend; Docker initializes the same columns. An inline, pre-render script restores account-matched cached settings in both Cloudflare HTML and the offline app shell, without preference cookies or personalized HTML caching.

Frontend Docker builds use the repository root as their context so the browser and API share the same validator:

```sh
docker build -f client/Dockerfile .
```

Compose supplies that context and mounts the shared validator for development.

## Usage analytics

Umami uses the self-hosted instance at `https://analytics.loicbellemarealford.ca` and website ID `6b5a8a72-b180-4df8-9c2b-b4bd00f75816`. If self-hosting, remove or replace the tracker configuration in `client/index.html`.

The tracker allowlist includes `app.openexpensesplitter.com`, the legacy `open-expense-splitter.loicba.me`, and `open-expense-splitter.pages.dev`. Localhost, preview deployments, and other self-hosted domains do not send telemetry unless the allowlists in `client/index.html` and `client/src/utils/analytics.ts` are updated.

React Router explicitly records initial and SPA pageviews. Automatic tracker pageviews are disabled to prevent duplicates.

Successful expense create/update/delete, CSV import, group/profile/preferences, invitation, and emoji changes generate fixed-name events with aggregate counts. Local saves are counted once, not again during sync replay. CSV preview and failed import attempts are also recorded.

Actions and errors occurring while the deferred script loads wait until DOM readiness. Tracking is not persisted or retried across offline reloads.

## Error diagnostics and privacy

Native Umami error tracking (v3.5+) records uncaught exceptions and unhandled rejections. API, sync, storage, authentication, CSV, service-worker, theme, and React error-boundary failures are explicitly reported.

Errors contain generic messages, app-bundle stack locations, route templates, status codes, and diagnostic request IDs, never raw messages or bodies. Cloudflare builds include the commit SHA as the error release label.

No session replay or user identification is enabled. A before-send allowlist strips query strings, fragments, group IDs, invitation tokens, dynamic titles, arbitrary event data, expense details, CSV data, and private error content. Tracking remains restricted to the production domains and respects Do Not Track and Global Privacy Control.

## Heatmaps

`client/src/utils/heatmaps.ts` implements only Umami's heatmap transport, using the website and host from the tracker script. Do not add `recorder.js`: its transport bypasses the before-send sanitizer, sends full URLs, and can enable DOM-based session replay through remote configuration.

The heatmap integration reads the dashboard's recorder configuration and honors `enabled`, `heatmapEnabled`, and `heatmapSampleRate`. Only sampled visits send click coordinates, scroll depth, viewport/page dimensions, timestamps, and sanitized route templates. The current dashboard sampling rate is 15%; not every visit will appear. It never loads replay code, captures DOM/input/text content, or honors `replayEnabled`, even if that setting is later changed in Umami.

Heatmaps use the standard tracker's anonymous session cache and batch at most 20 events, flushing every five seconds or when the page is hidden or exited. Missing sessions, blocked trackers, and delivery failures are logged without persistence or retries. DNT, GPC, local opt-out (`umami.disabled`), and production-domain restrictions also apply. Heatmap requests omit the HTTP referrer. Dynamic routes are aggregated, so select route templates such as `/groups/:id` in the dashboard, not actual group or invitation URLs.

## Reading the dashboard

Pageviews appear under pages/visits, action events under **Events**, and error reports under **Errors**. Umami ignores bot user agents even when `/api/send` returns HTTP 200.

Deployment checks may record a `telemetry_check` event and an error labeled **Telemetry verification (not an application failure)** with source `diagnostic`. These are not real expense actions or app crashes.
