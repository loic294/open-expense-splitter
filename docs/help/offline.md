---
description: Install Open Expense Splitter as a PWA, prepare it online, edit expenses offline, and resolve sync conflicts without losing pending changes.
---

# Install & work offline

## Install the app

Use your browser's install option to add the app to your device. On an iPhone or iPad, open it in Safari and choose **Add to Home Screen** from the share menu.

Installation needs a secure website address (`https://`) or a local development address.

## Get ready before disconnecting

Sign in while online and wait for **Ready for offline use**. Open the group you plan to work on. Previously loaded contacts and exchange rates can be used offline; missing rates need internet.

![The offline status and pending-change indicator above a sample group](/screenshots/offline.png)

## What works offline

You can edit expenses, your profile, group details, display currency, visible columns, and category or tag emojis. Changes stay on your device until they can sync.

Creating groups, invitations, membership changes, and CSV imports still need internet. These documentation pages also need a connection unless your browser has already cached them; they are not part of the app's offline package.

## Reconnect and sync

Keep the app open after reconnecting. Changes are sent in order, including changes saved before a reload. While online, the app renews expired tokens automatically and retries an unauthorized request once with a fresh token. If the Auth0 session or refresh token can no longer be renewed, choose **Sign in again** and select your login method. A stalled sign-in check offers recovery instead of leaving the loading screen indefinitely.

The app retries its connection even when no changes are pending. A sign-in warning clears after a successful sync; if it persists, use **Sign in again**. Your pending changes stay saved on this device.

If another device changed an item, syncing pauses. Compare both versions, then choose **Keep local changes** or **Use server version**. If a change is rejected, it remains saved so you can retry.

Sync pending changes before importing, inviting people, or changing membership. App updates wait until the pending-change list is empty.

::: warning Protect unsynced changes
Do not clear browser data or uninstall while changes are pending. That can delete changes that have not reached the server. Logging out disables offline access but keeps pending changes for the same account's next sign-in.
:::

Local copies are not encrypted by the app. Avoid offline use on a shared device.
