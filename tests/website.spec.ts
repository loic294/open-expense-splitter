import { test, expect } from "@playwright/test";

const paths = [
  "/", "/features/", "/pricing/", "/compare/",
  "/compare/splitwise/", "/compare/settle-up/", "/compare/tricount/",
  "/use-cases/", "/use-cases/dinner-with-friends/", "/use-cases/travel/", "/use-cases/households/",
];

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
    if (["/", "/pricing/", "/compare/", "/use-cases/travel/"].includes(path)) {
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
