import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

declare global {
  interface Window {
    themeAtFirstFrame?: string;
  }
}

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
  await page.evaluate(async () => {
    localStorage.setItem("expense-splitter:offline-session", JSON.stringify({ sub: "pwa-test", name: "Test user" }));
    const profile = { id: "user_pwa-test", name: "Test user", email: "test@example.test", picture: "" };
    const group = { id: "trip", name: "Offline trip", emoji: "T", owner_id: profile.id, description: null, canEdit: true, members: [{ ...profile, is_temporary: 0 }] };
    const spending = { id: "train", batch_id: "trip", name: "Train", description: "Train", details: "Tickets", amount: 12.5, currency: "USD", date: "2026-11-28", category: "Travel", tags: "Trip", paid_by_id: profile.id, split_type: "equal", split_data: JSON.stringify({ includedMemberIds: [profile.id], values: {} }) };
    const data = {
      snapshot: {
        resources: { profile, "group:trip": { id: group.id, name: group.name, emoji: group.emoji, owner_id: group.owner_id, description: null }, "spending:train": spending, "currency:trip": null, "columns:trip": null, mapping: null },
        cache: {
          "/api/me": profile, "/api/groups": { batches: [group], total: 1 },
          "/api/spendings?batchId=trip": { spendings: [{ ...spending, transaction_date: spending.date, split_data: JSON.parse(spending.split_data) }] },
          "/api/groups/trip/currency-preference": { currency: "USD", supportedCurrencies: ["USD", "CAD"] },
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
  });
  // Enter the remembered-account UI while the browser can still download its app files.
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.reload();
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
