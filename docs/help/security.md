---
description: Understand hosted security protections, group visibility, unencrypted offline copies, and the limitations of Open Expense Splitter.
---

# Security & your data

Open Expense Splitter is for everyday shared expenses, not sensitive financial records. This page explains the protections in the [public Cloudflare instance](https://app.openexpensesplitter.com), and their limits.

::: warning Not independently audited
The app has not had an external third-party security audit. No website can promise complete security. Do not enter bank account details, card numbers, passwords, identity documents, or highly confidential financial information.
:::

## The public Cloudflare instance

The public app runs on Cloudflare Pages and Workers, with its database in Cloudflare D1.

| Protection | What it means for you |
| --- | --- |
| A secure HTTPS connection | Information is encrypted while travelling between your browser and the website. Use `https://app.openexpensesplitter.com`. |
| Encrypted database storage | Cloudflare encrypts D1-managed data while it is stored, including database metadata and inactive databases. Cloudflare manages the encryption keys. |
| Protected database connections | Cloudflare also encrypts data travelling between Workers and D1. |
| Account and group checks | The server checks sign-in and whether you own or belong to a group before returning its expenses. |

These database protections are provided automatically by Cloudflare D1. See [Cloudflare's data security documentation](https://developers.cloudflare.com/d1/reference/data-security/) for details.

**This is not end-to-end encryption.** The server needs to read expenses to calculate balances and reports. Encryption does not prevent authorized service operators or hosting providers from accessing data through their systems, and it does not protect against every software bug or stolen account.

Cloudflare's security certifications describe Cloudflare's services; they are not a security audit or certification of Open Expense Splitter.

## Who can see your expenses?

The public website and these help pages are available to anyone. That does **not** make your expense records public.

You sign in through Auth0, the app's sign-in service. The server checks the sign-in information before accepting protected requests and checks group ownership or membership before returning group expenses.

People in the same group can see its shared expenses, member information, and balances. Add only people you intend to share that information with. Do not put private information in names, notes, categories, or tags that other members should not see.

Share invitation links only with their intended recipients. Group invitations tied to an email address must be accepted using the matching account. See [Groups & invitations](./groups.md).

## Copies saved on your device

The app saves account-specific copies of expenses and settings in your browser for [offline use](./offline.md). **Those local copies are not encrypted by the app**, even when you use the Cloudflare instance.

Use a device lock and avoid offline use on shared or public computers. Someone with access to your unlocked device or browser storage may be able to read local data.

Signing out disables offline access but preserves unsynced changes for the same account's next sign-in. Clearing site data removes local copies and any changes that have not synced. Sync first; signing out is not the same as deleting all local data.

## Sign-in and AI assistants

Keep your sign-in account secure. Use a strong, unique password and additional sign-in protection if your sign-in provider offers it. Never share a sign-in token, password, or server secret.

Connecting an AI assistant through MCP requires sign-in and permission. Read-only access cannot use write tools; write access allows the supported changes to groups and expenses.

An assistant you authorize may receive expense data in its own service. Review that service's privacy practices and approve only the access you need. Read [MCP setup](../development/mcp.md) before connecting a client.

## Analytics and service logs

The app uses self-hosted Umami analytics for usage information and limited error diagnostics. Its analytics code removes account identifiers, expense contents, and invitation tokens before sending events. It respects browser Do Not Track and Global Privacy Control signals.

Sampled heatmaps collect click positions, scroll depth, page dimensions, and generic route labels across the app. They do not record page contents, input values, or session replay.

This is not a promise that no information is logged anywhere. Hosting and sign-in services may keep request and operational logs, and Cloudflare provides website performance analytics. Read the [Privacy Policy](https://app.openexpensesplitter.com/privacy) for the fuller explanation.

## If you run your own copy

The built-in Node.js and Docker database files are **not encrypted at rest by default**. The operator must arrange HTTPS, protect database files and backups, restrict server access, and keep software updated.

Cloudflare's D1 storage protections do not automatically apply to a database on your own computer or server. Browser offline copies still need the same device precautions in either setup.

## Ask a question or report a concern

For general questions, use [Support & troubleshooting](./support.md). Public GitHub issues are suitable only for information you are comfortable publishing.

If you think you found a security problem, [email support privately](./contact.md). Do not post real expense data, credentials, or instructions exposing other people's information in a public issue.
