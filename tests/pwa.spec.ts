import { test, expect } from "@playwright/test";

test("installed app renders and persists edits after a real offline reload", async ({ page, context }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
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
  expect(errors).toEqual([]);
  await context.setOffline(false);
});
