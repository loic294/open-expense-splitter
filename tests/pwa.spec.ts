import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

declare global {
  interface Window {
    themeAtFirstFrame?: string;
  }
}

async function seedOfflineAccount(page: Page, insights = false, currency = "USD", groupsMode: "single" | "multiple" | "empty" = "single", memberCount = 1) {
  await page.evaluate(async ({ insights, currency, groupsMode, memberCount }) => {
    localStorage.setItem("expense-splitter:offline-session", JSON.stringify({ sub: "pwa-test", name: "Test user" }));
    const profile = { id: "user_pwa-test", name: "Test user", email: "test@example.test", picture: "" };
    const group = { id: "trip", name: "Offline trip", emoji: "T", owner_id: profile.id, description: null, canEdit: true, members: [{ ...profile, is_temporary: 0 }] };
    for (let index = 1; index < memberCount; index++) {
      group.members.push({ id: `member-${index}`, name: `Member ${index}`, email: "", picture: "", is_temporary: 0 });
    }
    const groups = groupsMode === "empty" ? [] : [group];
    if (groupsMode === "multiple") {
      group.emoji = "🏖️";
      group.members[0].picture = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect width='40' height='40' fill='gold'/%3E%3C/svg%3E";
      groups.push({ ...group, id: "household", name: "Household", emoji: "🏠", members: [{ id: "guest", name: "Guest", email: "", picture: "", is_temporary: 1 }] });
      localStorage.setItem("selectedGroupId", "trip");
    }
    const spending = { id: "train", batch_id: "trip", name: "Train", description: "Train", details: "Tickets", amount: 12.5, currency: "USD", date: "2026-11-28", category: "Travel", tags: "Trip", paid_by_id: profile.id, split_type: "equal", split_data: JSON.stringify({ includedMemberIds: [profile.id], values: {} }) };
    if (insights) group.members.push({ id: "blair", name: "Blair", email: "blair@example.test", picture: "", is_temporary: 0 });
    const spendings = insights ? [
      spending,
      { ...spending, id: "dinner", name: "Dinner", amount: 40, category: "Food", tags: "Trip, Dining", paid_by_id: "blair", split_data: JSON.stringify({ includedMemberIds: [profile.id, "blair"], values: {} }) },
      { ...spending, id: "taxi", name: "Taxi", amount: 10, tags: "", paid_by_id: "blair" },
      { ...spending, id: "reimbursement", name: "Reimbursement", amount: -5 },
    ] : [spending];
    const data = {
      snapshot: {
        resources: { profile, "group:trip": { id: group.id, name: group.name, emoji: group.emoji, owner_id: group.owner_id, description: null }, ...Object.fromEntries(spendings.map((expense) => [`spending:${expense.id}`, expense])), "currency:trip": null, "columns:trip": null, mapping: null },
        cache: {
          "/api/me": profile, "/api/groups": { batches: groups, total: groups.length },
          "/api/spendings?batchId=trip": { spendings: spendings.map((expense) => ({ ...expense, transaction_date: expense.date, split_data: JSON.parse(expense.split_data) })) },
          "/api/groups/trip/currency-preference": { currency, supportedCurrencies: ["USD", "CAD"] },
          "/api/groups/trip/column-visibility": { visibleColumns: ["name", "amount", "currency", "date", "paid_by", "split"] },
          "/api/batches/trip/emojis": { category: {}, tag: {} }, "/api/spendings/import-mapping": { mapping: {} },
        },
      },
      queue: [], reads: { "GET:/api/contacts:{}": { contacts: [], sentInvites: [] } }, updatedAt: Date.now(),
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("expense-splitter-offline", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("accounts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      tx.objectStore("accounts").put(data, "|pwa-test");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, { insights, currency, groupsMode, memberCount });
}

test("the approved SVG is shared by the app, docs, favicon and install icons", async ({ page, request }, testInfo) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.reload();
  const logo = page.getByRole("img", { name: "Open Expense Splitter logo", exact: true });
  await expect(logo).toBeVisible();
  const logoUrl = await logo.getAttribute("src");
  if (!logoUrl) throw new Error("Missing app logo URL");
  const approved = readFileSync("client/src/assets/OpenExpenseSplitterLogo.svg", "utf8");
  for (const url of [logoUrl, "/favicon.svg", "/docs/logo.svg"]) {
    const response = await request.get(url);
    expect(response.ok(), url).toBe(true);
    expect(await response.text(), url).toBe(approved);
  }
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/favicon.svg");
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute("href");
  if (!manifestUrl) throw new Error("Missing install manifest");
  const manifestResponse = await request.get(manifestUrl);
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json() as { icons: { src: string; purpose?: string }[] };
  const icons = [
    { src: "/favicon.png" },
    { src: "/apple-touch-icon.png" },
    ...manifest.icons,
  ];
  expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  const results = await page.evaluate(async ({ icons, logoUrl }) => {
    const load = async (src: string) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image;
    };
    const vector = await load(logoUrl);
    return Promise.all(icons.map(async (icon) => {
      const image = await load(icon.src);
      const size = image.naturalWidth;
      const actual = document.createElement("canvas");
      actual.width = actual.height = size;
      actual.getContext("2d")!.drawImage(image, 0, 0);
      const pixels = actual.getContext("2d")!.getImageData(0, 0, size, size).data;
      const expected = document.createElement("canvas");
      expected.width = expected.height = size;
      const context = expected.getContext("2d")!;
      const maskable = icon.purpose === "maskable";
      if (maskable || icon.src.includes("apple-touch")) {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, size, size);
      }
      const padding = maskable ? size / 8 : 0;
      context.drawImage(vector, padding, padding, size - padding * 2, size - padding * 2);
      const reference = context.getImageData(0, 0, size, size).data;
      let error = 0;
      let unsafePixels = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        for (let channel = 0; channel < 4; channel++) {
          error += Math.abs(pixels[index + channel] - reference[index + channel]);
        }
        if (maskable && Math.hypot(index / 4 % size + 0.5 - size / 2, Math.floor(index / 4 / size) + 0.5 - size / 2) > size * 0.4) {
          if (pixels.slice(index, index + 4).some((channel) => channel !== 255)) unsafePixels++;
        }
      }
      return { src: icon.src, error: error / pixels.length, unsafePixels };
    }));
  }, { icons, logoUrl });
  for (const result of results) {
    expect(result.error, result.src).toBeLessThan(3);
    expect(result.unsafePixels, result.src).toBe(0);
  }
  await page.screenshot({ path: testInfo.outputPath("logo-light.png"), fullPage: true, animations: "disabled" });
});

for (const memberCount of [4, 7]) {
  test(`group cards cap avatars at four and bottom-align Open with ${memberCount} members`, async ({ page }, testInfo) => {
    await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
    await page.goto("/");
    await seedOfflineAccount(page, false, "USD", "single", memberCount);
    await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
    await page.reload();
    const card = page.getByRole("region", { name: "Offline trip", exact: true });
    const members = card.getByRole("list", { name: "Group members" });
    await expect(members.getByRole("img")).toHaveCount(4);
    await expect(members.getByRole("listitem")).toHaveCount(memberCount > 4 ? 5 : 4);
    if (memberCount > 4) {
      await expect(members.getByLabel("3 more members", { exact: true })).toHaveText("+3");
      await expect(card.getByRole("img", { name: "Member 4", exact: true })).toHaveCount(0);
    }
    const open = card.getByRole("link", { name: "Open", exact: true });
    for (const width of [320, 390, 640, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const memberBounds = await members.boundingBox();
      const memberBlockBounds = await members.locator("..").boundingBox();
      const buttonBounds = await open.boundingBox();
      expect(Math.abs(
        memberBlockBounds!.y + memberBlockBounds!.height -
        (buttonBounds!.y + buttonBounds!.height),
      )).toBeLessThan(1);
      expect(memberBounds!.x + memberBounds!.width).toBeLessThanOrEqual(buttonBounds!.x);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath("inline-members.png"), animations: "disabled" });
  });
}

test("group landing cards show all groups and members instead of redirecting to the remembered group", async ({ page }, testInfo) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page, true, "USD", "multiple");
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.reload();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Your groups", exact: true })).toBeVisible();
  const trip = page.getByRole("region", { name: "Offline trip", exact: true });
  const household = page.getByRole("region", { name: "Household", exact: true });
  await expect(trip.getByText("🏖️", { exact: true })).toBeVisible();
  await expect(trip.getByRole("img", { name: "Test user", exact: true })).toBeVisible();
  await expect(trip.getByRole("img", { name: "Blair", exact: true })).toContainText("B");
  await expect(household.getByRole("img", { name: "Guest", exact: true })).toContainText("G");
  for (const name of ["Test user", "Blair"]) {
    const member = trip.locator(".tooltip").filter({
      has: page.getByRole("img", { name, exact: true }),
    });
    await expect(member).toHaveAttribute("data-tip", name);
    await member.hover();
    await expect.poll(() => member.evaluate((element) =>
      getComputedStyle(element, "::before").opacity,
    )).toBe("1");
    expect(await member.evaluate((element) =>
      getComputedStyle(element, "::before").content,
    )).toBe(`"${name}"`);
  }
  await page.getByRole("heading", { name: "Your groups", exact: true }).hover();
  const titleLink = trip.getByRole("link", { name: "Offline trip", exact: true });
  await expect(titleLink).toHaveAttribute("href", "/groups/trip");
  await expect(titleLink).toHaveCSS("text-decoration-line", "none");
  await titleLink.hover();
  const supportsHover = await page.evaluate(() => matchMedia("(hover: hover)").matches);
  await expect(titleLink).toHaveCSS("text-decoration-line", supportsHover ? "underline" : "none");
  await page.getByRole("heading", { name: "Your groups", exact: true }).hover();
  await expect(trip.getByRole("link", { name: "Open", exact: true })).toHaveAttribute("href", "/groups/trip");
  const openGroup = household.getByRole("link", { name: "Open", exact: true });
  await expect(openGroup).toHaveClass(/\bbtn-ghost\b/);
  await expect(openGroup.locator("svg.lucide-arrow-right")).toBeVisible();
  const buttonBounds = await openGroup.boundingBox();
  const cardBounds = await household.boundingBox();
  expect(buttonBounds!.width).toBeLessThan(cardBounds!.width / 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("group-cards.png"), fullPage: true, animations: "disabled" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath("group-cards-dark.png"), fullPage: true, animations: "disabled" });
  await trip.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL("/groups/trip");
  await page.getByRole("button", { name: "Open Expense Splitter", exact: false }).click();
  await expect(page).toHaveURL("/");
  await expect(household).toBeVisible();
  await titleLink.click();
  await expect(page).toHaveURL("/groups/trip");
  expect(await page.evaluate(() => localStorage.getItem("selectedGroupId"))).toBe("trip");
});

test("empty group landing keeps the overview and offers group creation", async ({ page }) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page, false, "USD", "empty");
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.reload();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "No groups yet", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create new group", exact: true })).toHaveAttribute("href", "/groups/new");
  await expect(page.getByRole("link", { name: "Open", exact: true })).toHaveCount(0);
});

test("homepage cards remain mounted during repeated background data refreshes", async ({ page }) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page, false, "USD", "multiple");
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.reload();
  const card = page.getByRole("region", { name: "Offline trip", exact: true });
  await expect(card).toBeVisible();
  const result = await card.evaluate(async (originalCard) => {
    let removals = 0;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const removed of record.removedNodes) {
          if (removed === originalCard || removed.contains(originalCard)) removals++;
        }
      }
    });
    observer.observe(document.getElementById("main-content")!, { childList: true, subtree: true });
    for (let index = 0; index < 3; index++) {
      window.dispatchEvent(new Event("expense-splitter:offline-refreshed"));
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    observer.disconnect();
    return { removals, stillMounted: originalCard.isConnected };
  });
  expect(result).toEqual({ removals: 0, stillMounted: true });
  await expect(card).toBeVisible();
});

test("open group keeps transaction inputs mounted and focused during background refreshes", async ({ page }) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("/groups/trip");
  const amount = page.getByRole("spinbutton", { name: "Amount", exact: true }).filter({ visible: true }).first();
  await expect(amount).toHaveValue("12.5");
  await amount.focus();
  const result = await amount.evaluate(async (originalInput) => {
    let removals = 0;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const removed of record.removedNodes) {
          if (removed === originalInput || removed.contains(originalInput)) removals++;
        }
      }
    });
    observer.observe(document.getElementById("main-content")!, { childList: true, subtree: true });
    for (let index = 0; index < 3; index++) {
      window.dispatchEvent(new Event("expense-splitter:offline-refreshed"));
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    observer.disconnect();
    return { removals, stillMounted: originalInput.isConnected, focused: document.activeElement === originalInput };
  });
  expect(result).toEqual({ removals: 0, stillMounted: true, focused: true });
  await expect(amount).toHaveValue("12.5");
});

test("emoji picker searches, dismisses and saves full emoji sequences in group settings", async ({ page, context }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("/groups/trip/edit");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  const trigger = page.getByRole("button", { name: "Choose group emoji", exact: true });
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "Choose group emoji", exact: true });
  await expect(picker).toBeVisible();
  await picker.getByLabel("Search emojis", { exact: true }).fill("family");
  await expect(picker.locator("[data-epr-part=emoji]").filter({ hasText: "👨‍👩‍👧‍👦" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("emoji-picker.png"), fullPage: true, animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toContainText("T");
  await trigger.click();
  await picker.getByLabel("Search emojis", { exact: true }).fill("family");
  const emojiButton = picker.locator("[data-epr-part=emoji]").filter({ hasText: "👨‍👩‍👧‍👦" });
  await emojiButton.click();
  await expect(picker).toBeHidden();
  await expect(trigger).toContainText("👨‍👩‍👧‍👦");
  await expect(page.getByRole("status").filter({ hasText: "pending change" })).toHaveCount(0);
  await page.getByRole("button", { name: "Update group", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Group updated" })).toBeVisible();
  await page.reload();
  await expect(trigger).toContainText("👨‍👩‍👧‍👦");
  await page.getByRole("button", { name: "Category emoji: Travel", exact: true }).click();
  const categoryPicker = page.getByRole("dialog", { name: "Category emoji: Travel", exact: true });
  await categoryPicker.getByLabel("Search emojis", { exact: true }).fill("airplane");
  await categoryPicker.locator("[data-epr-part=emoji]").first().click();
  await expect(categoryPicker).toBeHidden();
  const remove = page.getByRole("button", { name: "Remove Category emoji: Travel", exact: true });
  await expect(remove).toBeVisible();
  await page.reload();
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(remove).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("report tabs and pie filters combine and reset on desktop and mobile", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page, true);
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("/groups/trip");
  const summary = page.getByRole("tab", { name: "Group summary", exact: true });
  const insights = page.getByRole("tab", { name: "Report insights", exact: true });
  await expect(summary).toHaveAttribute("aria-selected", "true");
  const settings = page.getByRole("button", { name: "Group settings", exact: true });
  const tabs = page.getByRole("tablist", { name: "Group overview", exact: true });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const tabBounds = await tabs.boundingBox();
    const settingsBounds = await settings.boundingBox();
    expect(Math.abs(
      tabBounds!.y + tabBounds!.height / 2 -
      (settingsBounds!.y + settingsBounds!.height / 2),
    )).toBeLessThan(1);
    expect(tabBounds!.x + tabBounds!.width).toBeLessThanOrEqual(settingsBounds!.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize(testInfo.project.use.viewport!);
  await summary.focus();
  await page.keyboard.press("ArrowRight");
  await expect(insights).toBeFocused();
  const report = page.getByRole("region", { name: "Report insights", exact: true });
  await expect(report.getByText("3 of 3 expenses")).toBeVisible();
  await expect(report.getByText("Total: USD $62.50", { exact: true })).toBeVisible();
  await expect(report.locator("svg")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Group summary", exact: true })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("report-insights.png"), fullPage: true });

  await report.getByRole("checkbox", { name: "Category: Travel", exact: true }).check();
  await expect(report.getByText("2 of 3 expenses")).toBeVisible();
  await expect(report.getByText("Total: USD $22.50", { exact: true })).toBeVisible();
  await report.getByRole("checkbox", { name: "Tags: Trip", exact: true }).check();
  await expect(report.getByText("Total: USD $12.50", { exact: true })).toBeVisible();
  await report.getByRole("checkbox", { name: "Paid by: Blair", exact: true }).check();
  await expect(report.getByText("0 of 3 expenses")).toBeVisible();
  await expect(report.getByText("No matching expenses")).toHaveCount(4);
  await report.getByRole("button", { name: "Clear filters" }).click();
  await expect(report.getByText("Total: USD $62.50", { exact: true })).toBeVisible();

  const foodSlice = report.getByRole("button", { name: /^Food:/ });
  await foodSlice.focus();
  await page.keyboard.press("Enter");
  await expect(report.getByRole("checkbox", { name: "Category: Food", exact: true })).toBeChecked();
  await expect(report.getByText("Total: USD $40.00", { exact: true })).toBeVisible();
  await summary.click();
  await expect(report).toBeHidden();
  await insights.click();
  await expect(report.getByText("Total: USD $40.00", { exact: true })).toBeVisible();
  await report.getByRole("button", { name: "Clear filters" }).click();
  await expect(report.getByRole("button", { name: "Clear filters" })).toBeDisabled();
  await expect(report.getByRole("checkbox", { name: "Category: Food", exact: true })).not.toBeChecked();
  const amount = page.getByRole("spinbutton", { name: "Amount", exact: true }).filter({ visible: true }).first();
  await amount.fill("24");
  await amount.blur();
  await expect(report.getByText("Total: USD $74.00", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath("report-insights-dark.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("reports show a recoverable error instead of mixing currencies when offline rates are missing", async ({ page }) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.goto("/");
  await seedOfflineAccount(page, true, "CAD");
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("/groups/trip");
  await page.getByRole("tab", { name: "Report insights", exact: true }).click();
  const report = page.getByRole("region", { name: "Report insights", exact: true });
  await expect(report.getByRole("alert")).toContainText("Could not convert all expenses");
  await expect(report.locator("svg")).toHaveCount(0);
  await expect(report.getByText(/^Total:/)).toHaveCount(0);
  await report.getByRole("button", { name: "Retry currency loading" }).click();
  await expect(report.getByRole("alert")).toContainText("Could not convert all expenses");
});

test("installed app renders and persists edits after a real offline reload", async ({ page, context }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("Browser error:", error.message);
  });
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-primary").trim().toLowerCase())).toBe("#ffc700");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-primary").trim().toLowerCase())).toBe("#ffc700");
  await page.emulateMedia({ colorScheme: "light" });
  await seedOfflineAccount(page);
  // Enter the remembered-account UI while the browser can still download its app files.
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your groups", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { name: "T Offline trip" })).toBeAttached();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: /^Offline/ })).toBeVisible();
  const amount = page.getByRole("spinbutton", { name: "Amount", exact: true }).filter({ visible: true });
  await expect(amount).toHaveValue("12.5");
  await amount.fill("24");
  await amount.blur();
  await expect(page.getByRole("status").filter({ hasText: "1 pending change" })).toBeVisible();
  await page.reload();
  await expect(amount).toHaveValue("24");
  await expect(page.getByRole("status").filter({ hasText: "1 pending change" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await amount.evaluate((element) => Number.parseFloat(getComputedStyle(element).height))).toBeGreaterThan(20);
  expect(await page.evaluate(() => [...document.styleSheets].every((sheet) => !sheet.href?.includes("cdn.")))).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("offline.png"), fullPage: true });
  await page.getByRole("button", { name: "Group settings", exact: true }).click();
  await page.getByRole("checkbox", { name: "Tags", exact: true }).check();
  await page.getByRole("button", { name: "Save Columns", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 pending changes" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Tags", exact: true })).toBeChecked();
  await page.getByLabel("Choose group theme: system", { exact: true }).click();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("status").filter({ hasText: "Theme saved." })).toBeVisible();
  await page.addInitScript(() => {
    requestAnimationFrame(() => { window.themeAtFirstFrame = document.documentElement.dataset.theme || "system"; });
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => window.themeAtFirstFrame)).toBe("dark");
  await page.getByLabel("Choose group theme: dark", { exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("group-themes.png"), fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Theme saved." })).toBeVisible();
  await page.goto("/profile");
  await page.getByPlaceholder("Your display name", { exact: true }).fill("Unsaved name");
  await page.getByLabel("Choose theme: system", { exact: true }).click();
  await page.getByRole("button", { name: "Forest", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
  await expect(page.getByRole("status").filter({ hasText: "Theme saved." })).toBeVisible();
  await expect(page.getByPlaceholder("Your display name", { exact: true })).toHaveValue("Unsaved name");
  await page.goto("/groups/trip");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/profile");
  await page.getByRole("checkbox", { name: "Always use my theme, even in groups" }).check();
  await expect(page.getByRole("status").filter({ hasText: "Theme saved." })).toBeVisible();
  await page.goto("/groups/trip");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
  await page.goto("/profile");
  await page.getByLabel("Choose theme: forest", { exact: true }).click();
  await page.getByRole("button", { name: "Custom", exact: true }).click();
  await page.getByLabel("Custom DaisyUI theme CSS").fill("body { color: red; }");
  await page.getByRole("button", { name: "Apply and save custom theme" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Use a DaisyUI theme variable block" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
  const css = readFileSync("tests/fixtures/daisyui-theme.css", "utf8");
  const input = `@import "https://example.test/style.css";\n${css.replace(
    "--depth: 0;", "--depth: 0;\n  --unsupported: 1;\n  background: red;",
  )}\nbody { display: none; }`;
  const editor = page.getByLabel("Custom DaisyUI theme CSS");
  await editor.evaluate((element, pasted) => {
    if (!(element instanceof HTMLTextAreaElement)) throw new Error("Expected theme editor");
    element.focus();
    element.select();
    const data = new DataTransfer();
    data.setData("text/plain", pasted);
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  }, input);
  await expect(page.getByRole("status").filter({ hasText: "Pasted theme cleaned." })).toBeVisible();
  const cleaned = await editor.inputValue();
  expect(cleaned).not.toMatch(/@plugin|@import|name:|default:|prefersdark:|unsupported|background|body/);
  expect(cleaned).toContain("color-scheme: dark;");
  expect(cleaned).toContain("--color-primary: oklch(54% 0.245 262.881);");
  expect(cleaned).toContain("--radius-field: 2rem;");
  await page.getByRole("button", { name: "Apply and save custom theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "custom");
  await expect(page.getByRole("status").filter({ hasText: "Theme saved." })).toBeVisible();
  await page.reload();
  await expect(editor).toHaveValue(cleaned);
  expect(await page.evaluate(() => window.themeAtFirstFrame)).toBe("custom");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-primary").trim())).toBe("oklch(54% 0.245 262.881)");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: testInfo.outputPath("custom-theme.png"), fullPage: true, animations: "disabled" });
  expect(errors).toEqual([]);
  await context.setOffline(false);
});

test("Umami hooks remove private route data and honor browser privacy signals", async ({ page }) => {
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.route("https://open-expense-splitter.loicba.me/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `http://127.0.0.1:4173${url.pathname}${url.search}` }) });
  });
  await page.goto("https://open-expense-splitter.loicba.me/privacy");
  const sanitized = await page.evaluate(() => {
    const hook = window.expenseSplitterBeforeSend;
    return [
      hook("event", { website: "test", url: "/groups/private-id/edit?email=private#token", referrer: "/invites/group/secret", title: "Private group", data: { email: "private" } }),
      hook("event", { website: "test", url: "/invites/platform/secret?code=private", referrer: "https://external.test/private?email=private" }),
      hook("identify", { id: "account" }),
      hook("event", { name: "private-click", url: "/profile" }),
    ];
  });
  expect(sanitized[0]).toMatchObject({ url: "/groups/:id/edit", referrer: "/invites/group/:token", title: "Open Expense Splitter" });
  expect(JSON.stringify(sanitized)).not.toContain("private");
  expect(sanitized[1]).toMatchObject({ url: "/invites/platform/:token", referrer: "https://external.test" });
  expect(sanitized[2]).toBe(false);
  expect(sanitized[3]).toBe(false);
  const disabled = await page.evaluate(() => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
    return window.expenseSplitterBeforeSend("event", { url: "/profile" });
  });
  expect(disabled).toBe(false);
});

test("the real Umami tracker receives SPA actions and errors without private data, and the logo works in dark mode", async ({ page }, testInfo) => {
  const sent: { type: string; payload: Record<string, unknown> }[] = [];
  await page.route("https://analytics.loicbellemarealford.ca/api/websites/*/recorder", (route) =>
    route.fulfill({ json: { enabled: false } }));
  await page.route("https://analytics.loicbellemarealford.ca/api/send", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { cache: "test-cache" } });
  });
  await page.route("https://app.openexpensesplitter.com/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `http://127.0.0.1:4173${url.pathname}${url.search}` }) });
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("https://app.openexpensesplitter.com/privacy");
  const pageviews = (path: string) => sent.filter((item) => item.type === "event" && !item.payload.name && item.payload.url === path);
  await expect.poll(() => pageviews("/privacy").length).toBe(1);
  await seedOfflineAccount(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("https://app.openexpensesplitter.com/groups/trip");
  await expect(page.getByRole("heading", { name: "T Offline trip" })).toBeAttached();
  await expect.poll(() => pageviews("/groups/:id").length).toBe(1);
  const logo = page.getByRole("img", { name: "Open Expense Splitter logo", exact: true });
  await expect(logo).toBeVisible();
  const pixels = await logo.evaluate(async (element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("Expected logo image");
    await element.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#141414";
    context.fillRect(0, 0, 128, 128);
    context.drawImage(element, 0, 0, 128, 128);
    return {
      paper: [...context.getImageData(20, 50, 1, 1).data],
      yellow: [...context.getImageData(104, 68, 1, 1).data],
      background: [...context.getImageData(64, 8, 1, 1).data],
      corner: [...context.getImageData(0, 0, 1, 1).data],
    };
  });
  expect(pixels.background).toEqual([20, 20, 20, 255]);
  expect(pixels.corner).toEqual([20, 20, 20, 255]);
  expect(pixels.paper.slice(0, 3).every((channel) => channel > 190)).toBe(true);
  expect(pixels.yellow[0]).toBeGreaterThan(240);
  expect(pixels.yellow[1]).toBeGreaterThan(180);
  expect(pixels.yellow[2]).toBeLessThan(160);
  await page.screenshot({ path: testInfo.outputPath("dark-logo.png"), fullPage: true, animations: "disabled" });
  const actionCount = (name: string) => sent.filter((item) => item.type === "event" && item.payload.name === name).length;
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("button", { name: "New expense", exact: true }).click();
  await expect.poll(() => actionCount("expense_created")).toBe(1);
  const amount = page.getByRole("spinbutton", { name: "Amount", exact: true }).filter({ visible: true }).first();
  await amount.fill("42");
  await amount.blur();
  await expect.poll(() => actionCount("expense_updated")).toBe(1);
  await page.locator('input[type="file"]').setInputFiles({
    name: "Private.csv", mimeType: "text/csv", buffer: Buffer.from("name,amount\nPrivate expense,42"),
  });
  await expect.poll(() => actionCount("import_started")).toBe(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByLabel("User profile menu for Test user", { exact: true }).click();
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL("https://app.openexpensesplitter.com/profile");
  await expect.poll(() => pageviews("/profile").length).toBe(1);
  await page.goBack();
  await expect.poll(() => pageviews("/groups/:id").length).toBe(2);
  expect(pageviews("/groups/:id")[1].payload.referrer).toBe("/profile");
  await page.evaluate(() => {
    setTimeout(() => { throw new TypeError("Private expense for private@example.test"); }, 0);
    void Promise.reject(new RangeError("Private rejected expense"));
  });
  await expect.poll(() => sent.filter((item) => item.type === "error").length).toBe(2);
  const types = sent.filter((item) => item.type === "error").map((item) => item.payload.name);
  expect(types.sort()).toEqual(["RangeError", "TypeError"]);
  expect(sent.filter((item) => item.type === "error").every((item) => item.payload.url === "/groups/:id")).toBe(true);
  expect(JSON.stringify(sent)).not.toMatch(/Private|private|trip|pwa-test|test@example|"amount"|"rows"|"email"|"token"/);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("expense-splitter-offline", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      const store = tx.objectStore("accounts");
      const request = store.get("|pwa-test");
      request.onsuccess = () => {
        const data = request.result;
        data.snapshot.cache["/api/me"].name = { invalid: "Private profile" };
        store.put(data, "|pwa-test");
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new Event("expense-splitter:offline-refreshed"));
  });
  await expect(page.getByRole("heading", { name: "The app could not load" })).toBeVisible();
  await expect.poll(() => sent.some((item) => item.type === "error" &&
    (item.payload.tags as Record<string, unknown>).source === "render")).toBe(true);
  expect(JSON.stringify(sent)).not.toContain("Private profile");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
  });
  const previous = actionCount("expense_created");
  await page.evaluate(async () => {
    await window.umami?.track("expense_created", { count: 1 });
    await window.umami?.captureException(new Error("Should not be sent"), { tags: { source: "diagnostic" } });
  });
  expect(actionCount("expense_created")).toBe(previous);
  expect(sent.some((item) => item.type === "error" &&
    (item.payload.tags as Record<string, unknown>).source === "diagnostic")).toBe(false);
});

test("heatmaps cover private app routes without recording contents or enabling replay", async ({ page }) => {
  const sent: { type: string; payload: { events: Record<string, unknown>[] } }[] = [];
  const recorderScripts: string[] = [];
  await page.route("https://analytics.loicbellemarealford.ca/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/script.js") return route.fulfill({ response: await route.fetch() });
    if (url.pathname === "/recorder.js") recorderScripts.push(url.href);
    if (url.pathname.endsWith("/recorder")) {
      return route.fulfill({ json: { enabled: true, heatmapEnabled: true, heatmapSampleRate: 1, replayEnabled: true, sampleRate: 1 } });
    }
    if (url.pathname === "/api/record") {
      sent.push(route.request().postDataJSON());
      expect(route.request().headers().referer).toBeUndefined();
    }
    return route.fulfill({ json: { cache: "heatmap-test-session" } });
  });
  await page.route("https://app.openexpensesplitter.com/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `http://127.0.0.1:4173${url.pathname}${url.search}` }) });
  });
  await page.goto("https://app.openexpensesplitter.com/privacy?email=private#secret");
  await expect.poll(() => page.evaluate(() => window.umami?.getSession?.()?.cache)).toBe("heatmap-test-session");
  await page.getByRole("heading", { name: "Privacy Policy", exact: true }).click();
  await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => sent.flatMap((item) => item.payload.events).some((event) => event.type === "click" && event.url === "/privacy")).toBe(true);
  expect(sent.flatMap((item) => item.payload.events).some((event) => event.type === "scroll" && event.scrollPct === 100)).toBe(true);

  await seedOfflineAccount(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("https://app.openexpensesplitter.com/groups/trip?email=private#secret");
  await expect(page.getByRole("heading", { name: "T Offline trip" })).toBeAttached();
  await expect.poll(() => page.evaluate(() => window.umami?.getSession?.()?.cache)).toBe("heatmap-test-session");
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("button", { name: "New expense", exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => sent.flatMap((item) => item.payload.events).some((event) => event.type === "click" && event.url === "/groups/:id")).toBe(true);
  expect(sent.every((item) => item.type === "heatmap")).toBe(true);
  expect(sent.flatMap((item) => item.payload.events).some((event) => event.type === "scroll")).toBe(true);
  expect(recorderScripts).toEqual([]);
  expect(JSON.stringify(sent)).not.toMatch(/private|secret|trip|Offline|Train|test@example|rrweb|node|text|input/i);

  const previous = sent.length;
  await page.evaluate(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true }));
  await page.getByRole("button", { name: "New expense", exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(100);
  expect(sent.length).toBe(previous);
});

for (const mode of ["dnt", "gpc", "opt-out", "disabled", "unsampled", "replay-only"] as const) {
  test(`heatmaps stay off for ${mode}`, async ({ page }) => {
    const requests: string[] = [];
    await page.addInitScript((privacyMode) => {
      if (privacyMode === "dnt") Object.defineProperty(navigator, "doNotTrack", { value: "1" });
      if (privacyMode === "gpc") Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
      if (privacyMode === "opt-out") localStorage.setItem("umami.disabled", "1");
    }, mode);
    await page.route("https://analytics.loicbellemarealford.ca/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      if (path === "/script.js") return route.fulfill({ response: await route.fetch() });
      if (path.endsWith("/recorder")) {
        return route.fulfill({ json: {
          enabled: mode !== "disabled", heatmapEnabled: mode !== "replay-only",
          heatmapSampleRate: mode === "unsampled" ? 0 : 1, replayEnabled: true, sampleRate: 1,
        } });
      }
      return route.fulfill({ json: { cache: "heatmap-test-session" } });
    });
    await page.route("https://app.openexpensesplitter.com/**", async (route) => {
      const url = new URL(route.request().url());
      await route.fulfill({ response: await route.fetch({ url: `http://127.0.0.1:4173${url.pathname}${url.search}` }) });
    });
    await page.goto("https://app.openexpensesplitter.com/privacy");
    await page.getByRole("heading", { name: "Privacy Policy", exact: true }).click();
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.waitForTimeout(100);
    expect(requests).not.toContain("/api/record");
    expect(requests).not.toContain("/recorder.js");
    if (["dnt", "gpc", "opt-out"].includes(mode)) expect(requests.some((path) => path.endsWith("/recorder"))).toBe(false);
  });
}
