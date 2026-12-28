import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

const base = process.env.DOCS_STANDALONE === "true" ? "/" : "/docs/";
const pages = [
  "index.md",
  ...["help", "development"].flatMap((section) =>
    readdirSync(`docs/${section}`).filter((file) => file.endsWith(".md")).map((file) => `${section}/${file}`)),
];

test("email reveal is disabled until the contact page is interactive", async ({ page }) => {
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route("**/*.js", async (route) => {
    await scriptsReady;
    await route.continue();
  });
  try {
    await page.goto(`${base}help/contact.html`, { waitUntil: "commit" });
    await expect(page.getByRole("button", { name: "Reveal support email" })).toBeDisabled();
  } finally {
    releaseScripts();
  }
  await page.getByRole("button", { name: "Reveal support email" }).click();
  await expect(page.getByRole("link", { name: "support@openexpensesplitter.com", exact: true }))
    .toHaveAttribute("href", "mailto:support@openexpensesplitter.com");
});

test("support contact works after client navigation without publishing the email in HTML", async ({ page, request }) => {
  const route = `${base}help/contact.html`;
  const response = await request.get(route);
  expect(await response.text()).not.toContain("support@openexpensesplitter.com");
  expect(await response.text()).not.toContain("mailto:");
  await page.goto(`${base}help/support.html`);
  await page.getByRole("link", { name: "contact support privately by email" }).click();
  await expect(page).toHaveURL(route);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal support email" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "support@openexpensesplitter.com", exact: true }))
    .toHaveAttribute("href", "mailto:support@openexpensesplitter.com");
  await page.reload();
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
});

test("every guide and its internal links and screenshots are served as documentation", async ({ page, request }) => {
  const descriptions = new Set<string>();
  for (const file of pages) {
    const route = `${base}${file.replace(/index\.md$/, "").replace(/\.md$/, ".html")}`;
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    const source = readFileSync(`docs/${file}`, "utf8");
    const title = source.match(/^# (.+)$/m)?.[1] || source.match(/^  text: (.+)$/m)?.[1];
    if (!title) throw new Error(`Missing page heading in docs/${file}`);
    await expect(page.locator(".VPContent h1")).toHaveText(title);
    const canonical = `https://docs.openexpensesplitter.com/${file.replace(/index\.md$/, "").replace(/\.md$/, ".html")}`;
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", canonical);
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description?.length, route).toBeGreaterThan(50);
    expect(descriptions.has(description!), `Duplicate description at ${route}`).toBe(false);
    descriptions.add(description!);
    const favicon = await page.locator('link[rel="icon"]').getAttribute("href");
    expect(favicon).toBe(`${base}logo.svg`);
    expect((await request.get(favicon!)).status()).toBe(200);
    const targets = await page.locator(".VPContent a[href], .VPContent img[src]").evaluateAll((elements) =>
      elements.map((element) => element instanceof HTMLAnchorElement ? element.href : (element as HTMLImageElement).src));
    for (const target of new Set(targets)) {
      const url = new URL(target);
      if (url.origin !== new URL(page.url()).origin || !url.pathname.startsWith(base)) continue;
      const asset = await request.get(url.href);
      expect(asset.status(), url.href).toBe(200);
      if (!/\.(png|svg)$/.test(url.pathname)) expect(await asset.text(), url.href).toContain("VPContent");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
  }
});

test("standalone docs publish their sitemap and serve directory and legacy links without hiding 404s", async ({ request }) => {
  test.skip(base !== "/", "Standalone Workers routing only");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  for (const file of pages) {
    const path = file.replace(/index\.md$/, "").replace(/\.md$/, ".html");
    expect(xml).toContain(`<loc>https://docs.openexpensesplitter.com/${path}</loc>`);
  }
  expect(xml).not.toContain("/404");
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://docs.openexpensesplitter.com/sitemap.xml");
  for (const path of ["/", "/development/", "/help/getting-started.html"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(await response.text()).toContain("VPContent");
  }
  const legacy = await request.get("/docs/help/splitting.html?from=old-site", { maxRedirects: 0 });
  expect(legacy.status()).toBe(301);
  expect(legacy.headers().location).toMatch(/\/help\/splitting\.html\?from=old-site$/);
  expect((await request.get("/missing-guide.html")).status()).toBe(404);
});

test("Help and Development navigation and local search work without sign-in", async ({ page }, testInfo) => {
  const signInRequests: string[] = [];
  await page.route("**/*.auth0.com/**", (route) => {
    signInRequests.push(route.request().url());
    return route.abort();
  });
  await page.goto(base);
  await expect(page.locator(".VPNavBarTitle")).toHaveText("Open Expense Splitter Docs");
  await expect(page.locator(".VPHomeFeatures a")).toHaveCount(9);
  await page.screenshot({ path: testInfo.outputPath("home-light.png"), fullPage: true });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath("home-dark.png"), fullPage: true });
  await page.emulateMedia({ colorScheme: "light" });
  await page.locator(".VPHomeFeatures a").filter({
    has: page.getByRole("heading", { name: "Know how your data is protected", exact: true }),
  }).click();
  await expect(page.locator("main h1")).toHaveText("Security & your data");
  await page.reload();
  await expect(page.locator("main h1")).toHaveText("Security & your data");
  await page.goto(base);
  await page.getByRole("button", { name: "Search", exact: false }).first().click();
  const search = page.getByRole("searchbox");
  await search.fill("reimbursements");
  await expect(page.locator(".VPLocalSearchBox")).toContainText("Balances");
  await search.fill("end-to-end encryption");
  await expect(page.locator(".VPLocalSearchBox")).toContainText("Security");
  await page.keyboard.press("Escape");
  await page.goto(`${base}development/`);
  await expect(page.locator("main h1")).toHaveText("Development");
  await page.screenshot({ path: testInfo.outputPath("development.png"), fullPage: true });
  await page.goto(`${base}help/getting-started.html`);
  await expect(page.locator("main h1")).toHaveText("Getting started");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath("help-dark.png"), fullPage: true });
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: testInfo.outputPath("help-light.png"), fullPage: true });
  expect(signInRequests).toEqual([]);
});

test("documentation stays independent of app service workers", async ({ page }) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  if (base === "/") {
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    await page.goto("/help/support.html");
    await page.reload();
    await expect(page.locator("main h1")).toHaveText("Support & troubleshooting");
    return;
  }
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.goto("/docs/help/support.html");
  await expect(page.locator("main h1")).toHaveText("Support & troubleshooting");
  await page.reload();
  await expect(page.locator("main h1")).toHaveText("Support & troubleshooting");
  const cachedDocs = await page.evaluate(async () => {
    const entries = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()));
    return entries.flat().filter((request) => new URL(request.url).pathname.startsWith("/docs/")).length;
  });
  expect(cachedDocs).toBe(0);
});
