import { test, expect } from "@playwright/test";

const paths = [
  "/", "/features/", "/pricing/", "/about/", "/compare/", "/contact/",
  "/compare/splitwise/", "/compare/settle-up/", "/compare/tricount/",
  "/use-cases/", "/use-cases/dinner-with-friends/", "/use-cases/travel/", "/use-cases/households/",
];

test("contact email is absent from page source and revealed only on request", async ({ page, request }) => {
  const response = await request.get("/contact/");
  expect(await response.text()).not.toContain("support@openexpensesplitter.com");
  expect(await response.text()).not.toContain("mailto:");
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Contact", exact: true }).click();
  await expect(page).toHaveURL(/\/contact\/$/);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal support email" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "support@openexpensesplitter.com", exact: true }))
    .toHaveAttribute("href", "mailto:support@openexpensesplitter.com");
  await expect(page.getByRole("button", { name: "Reveal support email" })).toHaveAttribute("aria-expanded", "true");
});

test("email reveal waits for its script before accepting clicks", async ({ page }) => {
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route("**/*.js", async (route) => {
    await scriptsReady;
    await route.continue();
  });
  try {
    await page.goto("/contact/", { waitUntil: "commit" });
    await expect(page.getByRole("button", { name: "Reveal support email" })).toBeDisabled();
  } finally {
    releaseScripts();
  }
  await page.getByRole("button", { name: "Reveal support email" }).click();
  await expect(page.getByRole("link", { name: "support@openexpensesplitter.com", exact: true }))
    .toHaveAttribute("href", "mailto:support@openexpensesplitter.com");
});

test("all marketing routes have content, working local links and images, and fit the viewport", async ({ page, request }, testInfo) => {
  const checked = new Set<string>();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const path of paths) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://openexpensesplitter.com${path}`);
    const metadata = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
    expect(metadata["@context"]).toBe("https://schema.org");
    expect(metadata["@graph"]).toContainEqual(expect.objectContaining({
      "@type": "WebPage", url: `https://openexpensesplitter.com${path}`,
    }));
    if (path === "/") {
      expect(metadata["@graph"]).toContainEqual(expect.objectContaining({
        "@type": "SoftwareApplication",
        offers: expect.objectContaining({ price: "0", priceCurrency: "USD" }),
      }));
    } else {
      const breadcrumbs = metadata["@graph"].find((item: { "@type": string }) => item["@type"] === "BreadcrumbList");
      expect(breadcrumbs.itemListElement.at(-1).item).toBe(`https://openexpensesplitter.com${path}`);
    }
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
    const targets = await page.locator("a[href], img[src]").evaluateAll((elements) =>
      elements.map((element) => element instanceof HTMLAnchorElement ? element.href : (element as HTMLImageElement).src));
    for (const target of new Set(targets)) {
      const url = new URL(target);
      if (url.origin !== new URL(page.url()).origin || checked.has(url.pathname)) continue;
      checked.add(url.pathname);
      expect((await request.get(url.href)).status(), target).toBe(200);
    }
    if (["/", "/pricing/", "/about/", "/compare/", "/use-cases/travel/"].includes(path)) {
      for (const image of await page.locator("main img").all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).complete && (element as HTMLImageElement).naturalWidth > 0)).toBe(true);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath(`${path.replaceAll("/", "-") || "home"}.png`), fullPage: true });
    }
  }
  expect(errors).toEqual([]);
});

test("About introduces the creator and links to projects and social profiles", async ({ page }, testInfo) => {
  await page.goto("/");
  const navigation = testInfo.project.name === "mobile" ? "Mobile navigation" : "Main navigation";
  if (testInfo.project.name === "mobile") await page.getByLabel("Open navigation").click();
  await page.getByRole("navigation", { name: navigation }).getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about\/$/);
  const main = page.getByRole("main");
  await expect(main).toContainText("the creator of Open Expense Splitter");
  await expect(main).toContainText("Montréal");
  await expect(main.getByRole("link", { name: "Visit my personal website" })).toHaveAttribute("href", "https://loicbellemarealford.ca/");
  for (const [name, slug] of [
    ["Open Media Backup", "open-media-backup"],
    ["Open Website Builder", "open-website-builder"],
    ["Immich Local App", "immich-local-app"],
    ["Node Task Runner", "node-task-runner"],
  ]) {
    await expect(main.getByRole("link", { name, exact: true })).toHaveAttribute("href", `https://github.com/loic294/${slug}`);
  }
  const socials = main.getByRole("navigation", { name: "Social profiles" });
  await expect(socials.getByRole("link")).toHaveCount(8);
  await expect(socials.getByRole("link", { name: "Bluesky" })).toHaveAttribute("href", "https://bsky.app/profile/loicba.bsky.social");
  await expect(socials.getByRole("link", { name: "Pixelfed" })).toHaveAttribute("href", "https://pixelfed.social/loic.ba");
});

test("static discovery metadata and search-focused titles are available", async ({ request, page }) => {
  const index = await request.get("/sitemap-index.xml");
  expect(index.status()).toBe(200);
  expect(await index.text()).toContain("https://openexpensesplitter.com/sitemap-0.xml");
  const sitemap = await request.get("/sitemap-0.xml");
  expect(sitemap.status()).toBe(200);
  for (const path of paths) expect(await sitemap.text()).toContain(`<loc>https://openexpensesplitter.com${path}</loc>`);
  expect(await sitemap.text()).not.toContain("/404");
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://openexpensesplitter.com/sitemap-index.xml");

  await page.goto("/");
  await expect(page).toHaveTitle(/Free Shared Expense Tracker/);
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toMatch(/^https:\/\/openexpensesplitter.com\//);
  expect((await request.get(new URL(image!).pathname)).status()).toBe(200);
  await page.goto("/use-cases/travel/");
  await expect(page).toHaveTitle(/Trip Expense Splitter/);
  const missing = await page.goto("/not-a-real-page/");
  expect(missing?.status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
});

test("native demo supports scenes, devices, and reduced-motion playback control", async ({ page }) => {
  await page.goto("/");
  const demo = page.locator("expense-demo");
  await expect(demo.getByRole("button", { name: "Play demo" })).toBeVisible();
  await expect(demo.locator('[data-scene="0"]')).toBeVisible();
  await demo.getByRole("button", { name: "2. Split" }).click();
  await expect(demo.locator('[data-scene="1"]')).toBeVisible();
  await expect(demo.locator('[data-scene="0"]')).toBeHidden();
  await demo.getByRole("button", { name: "Mobile", exact: true }).click();
  await expect(demo).toHaveAttribute("data-device", "mobile");
  await expect(demo.getByRole("button", { name: "Mobile", exact: true })).toHaveAttribute("aria-pressed", "true");
  await demo.getByRole("button", { name: "3. Settle" }).click();
  await expect(demo.locator('[data-scene="2"]')).toBeVisible();
  await expect(demo.locator('[data-scene="2"]')).toContainText("$40");
  await demo.getByRole("button", { name: "Desktop", exact: true }).click();
  await expect(demo).toHaveAttribute("data-device", "desktop");
  await demo.getByRole("button", { name: "Play demo" }).click();
  await expect(demo.getByRole("button", { name: "Pause demo" })).toBeVisible();
  await demo.getByRole("button", { name: "Pause demo" }).click();
  await expect(demo.getByRole("button", { name: "Play demo" })).toBeVisible();
});

test("autoplay alternates desktop and mobile and pauses for reduced motion", async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.locator("expense-demo").scrollIntoViewIfNeeded();
  await expect(page.locator("expense-demo [data-pause]")).toBeVisible();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(5100);
  await expect(page.locator('expense-demo [data-scene="1"]')).toBeVisible();
  await expect(page.locator("expense-demo")).toHaveAttribute("data-device", "mobile");
  await page.clock.fastForward(5100);
  await expect(page.locator('expense-demo [data-scene="2"]')).toBeVisible();
  await expect(page.locator("expense-demo")).toHaveAttribute("data-device", "desktop");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByRole("button", { name: "Play demo" })).toBeVisible();
  await page.clock.fastForward(15000);
  await expect(page.locator('expense-demo [data-scene="2"]')).toBeVisible();
});

test("navigation, FAQs, pricing, and source links work without JavaScript", async ({ browser }, testInfo) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: testInfo.project.use.viewport });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Shared expenses.");
  await expect(page.getByRole("button", { name: "Pause demo" })).toBeHidden();
  await expect(page.getByRole("button", { name: "2. Split" })).toBeHidden();
  await page.locator("summary").filter({ hasText: "Does it move money?" }).click();
  await expect(page.getByText("It calculates balances and suggests reimbursements.", { exact: false })).toBeVisible();
  if (testInfo.project.name === "mobile") {
    await page.getByLabel("Open navigation").click();
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Pricing", exact: true }).click();
  } else {
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Pricing", exact: true }).click();
  }
  await expect(page.locator("h1")).toContainText("Simple pricing.");
  await expect(page.getByRole("link", { name: "Buy me a coffee" })).toHaveAttribute("href", "https://buymeacoffee.com/loicba");
  await expect(page.locator("main")).toContainText("Hosted pricing may change");
  await context.close();
});

test("AI promotion, scenario guides, and comparison limits are explicit", async ({ page }) => {
  for (const path of ["/", "/features/"]) {
    await page.goto(path);
    const ai = page.getByRole("region", { name: /A little help.*AI assistant/ });
    await expect(ai).toContainText("Receipt reading happens in your assistant");
    await expect(ai.getByRole("link", { name: "Connect your assistant" })).toHaveAttribute("href",
      "https://docs.openexpensesplitter.com/development/mcp-clients.html");
  }
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Feature requests" })).toHaveAttribute("href",
    "https://github.com/loic294/open-expense-splitter/discussions/categories/feature-requests");
  for (const scenario of ["travel", "households"]) {
    await page.goto(`/use-cases/${scenario}/`);
    await expect(page.getByRole("link", { name: /^See how it works/ })).toHaveCount(4);
    await expect(page.getByRole("link", { name: "Walk through CSV imports" })).toHaveAttribute("href",
      "https://docs.openexpensesplitter.com/help/csv-import.html");
    await expect(page.locator('img[src*="csv-preview"]')).toHaveCount(1);
  }
  await page.goto("/compare/");
  const table = page.getByRole("table");
  await expect(table.getByRole("row", { name: /Read a receipt into an expense/ })).toContainText("Via AI assistant + MCP");
  await expect(table.getByRole("row", { name: /Store receipt photos in the app/ })).toContainText("No built-in receipt attachment storage");
  await expect(table.getByRole("row", { name: /Currency conversion/ })).toContainText("Requires paid plan");
  const selfHosting = table.getByRole("row", { name: /^Self-hosting/ });
  await expect(selfHosting.getByText("Not included.", { exact: true })).toHaveCount(3);
  await expect(selfHosting.getByText("Included.", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Free · Premium US$3.99/month or $19.99/year", { exact: true })).toBeVisible();
});
