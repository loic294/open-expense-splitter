import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

const base = process.env.DOCS_STANDALONE === "true" ? "/" : "/docs/";
const pages = [
  "index.md",
  ...["help", "development"].flatMap((section) =>
    readdirSync(`docs/${section}`).filter((file) => file.endsWith(".md")).map((file) => `${section}/${file}`)),
];

test("every guide and its internal links and screenshots are served as documentation", async ({ page, request }) => {
  for (const file of pages) {
    const route = `${base}${file.replace(/index\.md$/, "").replace(/\.md$/, ".html")}`;
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    const source = readFileSync(`docs/${file}`, "utf8");
    const title = source.match(/^# (.+)$/m)?.[1] || source.match(/^  text: (.+)$/m)?.[1];
    if (!title) throw new Error(`Missing page heading in docs/${file}`);
    await expect(page.locator(".VPContent h1")).toHaveText(title);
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
