import { test, expect, type Page, type Locator } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

async function seedSampleAccount(page: Page) {
  await page.goto("/");
  await page.evaluate(async () => {
    const profile = { id: "user_docs", name: "Alex", email: "alex@example.test", picture: "" };
    const members = [
      { ...profile, is_temporary: 0 },
      { id: "blair", name: "Blair", email: "blair@example.test", picture: "", is_temporary: 0 },
      { id: "casey", name: "Casey", email: "", picture: "", is_temporary: 1 },
    ];
    const group = { id: "weekend", name: "Weekend in the city", emoji: "🌇", owner_id: profile.id, description: null, canEdit: true, members };
    const split = { includedMemberIds: members.map((member) => member.id), values: {} };
    const purchases = [
      { id: "dinner", name: "Friday dinner", amount: 90, category: "Food", tags: "Weekend, Dinner", paid_by_id: profile.id },
      { id: "train", name: "Train tickets", amount: 45, category: "Travel", tags: "Weekend", paid_by_id: "blair" },
      { id: "museum", name: "Museum tickets", amount: 30, category: "Activities", tags: "Weekend, Shared", paid_by_id: profile.id },
    ].map((expense) => ({
      ...expense, batch_id: group.id, description: expense.name, details: "",
      currency: "USD", date: "2026-11-27", split_type: "equal", split_data: JSON.stringify(split),
    }));
    const data = {
      snapshot: {
        resources: {
          profile, "group:weekend": { id: group.id, name: group.name, emoji: group.emoji, owner_id: group.owner_id, description: null },
          ...Object.fromEntries(purchases.map((expense) => [`spending:${expense.id}`, expense])),
          "currency:weekend": null, "columns:weekend": null, mapping: null,
        },
        cache: {
          "/api/me": profile, "/api/groups": { batches: [group], total: 1 },
          "/api/spendings?batchId=weekend": {
            spendings: purchases.map((expense) => ({ ...expense, transaction_date: expense.date, split_data: split })),
            categories: ["Activities", "Food", "Travel"], tags: ["Dinner", "Shared", "Weekend"],
          },
          "/api/groups/weekend/currency-preference": { currency: "USD", supportedCurrencies: ["USD", "CAD", "EUR"] },
          "/api/groups/weekend/column-visibility": { visibleColumns: ["name", "amount", "currency", "split", "paid_by", "date", "category", "tags"] },
          "/api/batches/weekend/emojis": { category: {}, tag: {} },
          "/api/spendings/import-mapping": { mapping: {} },
        },
      },
      queue: [], reads: { "GET:/api/contacts:{}": { contacts: [members[1]], sentInvites: [] } }, updatedAt: Date.now(),
    };
    localStorage.setItem("expense-splitter:offline-session", JSON.stringify({ sub: "docs", name: profile.name }));
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("expense-splitter-offline", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("accounts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("accounts", "readwrite");
      transaction.objectStore("accounts").put(data, "|docs");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  });
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
  await page.goto("/groups/weekend");
  await expect(page.getByRole("heading", { name: "Weekend in the city", exact: true })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Amount", exact: true }).first()).toHaveValue("90");
}

test("capture real feature screens with fictional sample expenses", async ({ page }) => {
  test.setTimeout(120000);
  const output = path.resolve("docs/public/screenshots");
  await mkdir(output, { recursive: true });
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSampleAccount(page);
  const capture = async (name: string, target?: Locator) => {
    await page.evaluate(() => document.fonts.ready);
    const options = { path: path.join(output, `${name}.png`), animations: "disabled" as const };
    if (target) {
      await expect(target).toBeVisible();
      await target.screenshot(options);
    }
    else await page.screenshot({ ...options, fullPage: true });
  };
  await capture("group");
  await capture("balances");
  await capture("expenses", page.locator("section").filter({ has: page.getByRole("heading", { name: "Transactions", exact: true }) }));
  await page.getByRole("tab", { name: "Report insights", exact: true }).click();
  await expect(page.getByRole("region", { name: "Report insights" }).locator("svg")).toHaveCount(4);
  await capture("reports");
  await page.getByRole("tab", { name: "Group summary", exact: true }).click();
  await page.getByRole("button", { name: /^Split:/ }).first().dblclick();
  await expect(page.getByRole("heading", { name: "Advanced split" })).toBeVisible();
  await page.getByRole("dialog").getByRole("combobox").filter({
    has: page.locator('option[value="percent"]'),
  }).selectOption("percent");
  const shares = page.getByRole("dialog").getByRole("spinbutton");
  await shares.nth(0).fill("50");
  await shares.nth(1).fill("25");
  await shares.nth(2).fill("25");
  await capture("splitting", page.getByRole("dialog").locator(".modal-box"));
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.locator('input[type="file"]').setInputFiles({
    name: "weekend-expenses.csv", mimeType: "text/csv",
    buffer: Buffer.from("Name,Amount,Currency,Date,Category,Tags\nLunch,36,USD,2026-11-28,Food,Weekend\nBus tickets,12,USD,2026-11-28,Travel,Weekend\n"),
  });
  await expect(page.getByRole("heading", { name: "Import transactions from CSV" })).toBeVisible();
  await capture("csv-import", page.getByRole("dialog").locator(".modal-box"));
  await page.getByRole("button", { name: "Import", exact: true }).scrollIntoViewIfNeeded();
  await capture("csv-preview", page.getByRole("dialog").locator(".modal-box"));
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Group settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Update group", exact: true })).toBeVisible();
  await capture("columns", page.locator("section").filter({ has: page.getByRole("button", { name: "Save Columns", exact: true }) }));
  await capture("emojis", page.locator(".card").filter({ has: page.getByRole("heading", { name: "Category & Tag Emojis", exact: true }) }));
  await page.goto("/profile");
  await expect(page.getByPlaceholder("Your display name", { exact: true })).toHaveValue("Alex");
  await capture("profile");
  await page.getByLabel("User profile menu for Alex", { exact: true }).click();
  await page.getByRole("button", { name: "Getting started guide", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome to Open Expense Splitter" })).toBeVisible();
  await capture("onboarding", page.getByRole("dialog").locator(".modal-box"));
  await page.getByRole("button", { name: "Skip guide", exact: true }).click();
  await page.getByLabel("Choose theme: system", { exact: true }).click();
  await capture("themes", page.locator("section").filter({ has: page.getByRole("heading", { name: "Appearance", exact: true }) }));
  await page.keyboard.press("Escape");
  await page.goto("/groups/weekend");
  const amount = page.getByRole("spinbutton", { name: "Amount", exact: true }).first();
  await amount.fill("96");
  await amount.blur();
  await expect(page.getByRole("status").filter({ hasText: "1 pending change" })).toBeVisible();
  await capture("offline");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("mobile-expenses");
});

test("capture group membership settings", async ({ page }) => {
  await mkdir(path.resolve("docs/public/screenshots"), { recursive: true });
  await page.route("https://analytics.loicbellemarealford.ca/**", (route) => route.abort());
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSampleAccount(page);
  await page.getByRole("button", { name: "Group settings", exact: true }).click();
  const form = page.locator("form").filter({
    has: page.getByRole("heading", { name: "Update group", exact: true }),
  });
  await expect(form).toBeVisible();
  const members = form.getByRole("region", { name: "Members", exact: true });
  await expect(members.getByRole("button", { name: "Create invite link for Casey" })).toBeVisible();
  await expect(page.getByText("Invite by email", { exact: true })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await form.screenshot({
    path: path.resolve("docs/public/screenshots/group-settings.png"),
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(members.getByRole("button", { name: "Create invite link for Casey" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const details = form.locator("section").filter({
    has: page.getByRole("heading", { name: "Update group", exact: true }),
  });
  await details.getByRole("group", { name: "Group name", exact: true }).getByRole("textbox").fill("Updated offline");
  await details.getByRole("button", { name: "Update group", exact: true }).click();
  await expect(details.getByText("Group updated", { exact: true })).toBeVisible();
});
