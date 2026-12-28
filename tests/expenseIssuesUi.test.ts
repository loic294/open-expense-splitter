import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

test("payer, exact splits, CSV participants and first-login guide work on desktop and mobile", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { MemoryRouter, Routes, Route } from "react-router-dom";
        import { AppDataProvider } from "./client/src/context/AppDataContext";
        import AppShell from "./client/src/components/AppShell";
        import TransactionSection from "./client/src/components/TransactionSection";
        import MemberAvatar from "./client/src/components/MemberAvatar";
        import AboutPage from "./client/src/pages/AboutPage";
        const group = { id: "trip", name: "Trip", emoji: "", canEdit: true, members: [
          { id: "alice", name: "Alice", email: "alice@example.test" },
          { id: "bob", name: "Bob", email: "bob@example.test" },
          { id: "casey", name: "Casey", email: "", is_temporary: 1 }
        ] };
        createRoot(document.getElementById("root")).render(
          <AppDataProvider><MemoryRouter initialEntries={[location.pathname]}>
            <Routes><Route element={<AppShell />}>
              <Route path="/groups/trip" element={<TransactionSection group={group} />} />
              <Route path="/" element={<MemberAvatar member={{ id: "broken", name: "Broken image", picture: "/broken.png" }} />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/invites/group/token" element={<p>Confirm invitation</p>} />
            </Route><Route path="/login" element={<h1>Sign in</h1>} /></Routes>
          </MemoryRouter></AppDataProvider>
        );
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    loader: { ".svg": "dataurl" },
    define: { "import.meta.env": JSON.stringify({ VITE_WEBSITE_URL: "https://openexpensesplitter.com" }) },
    plugins: [{
      name: "expense-issue-fixture",
      setup(build) {
        build.onResolve({ filter: /(?:^|\/)api$/ }, () => ({ path: "api", namespace: "fixture" }));
        build.onResolve({ filter: /offline\/context$/ }, () => ({ path: "offline", namespace: "fixture" }));
        build.onResolve({ filter: /^@auth0\/auth0-react$/ }, () => ({ path: "auth", namespace: "fixture" }));
        build.onResolve({ filter: /utils\/analytics$/ }, () => ({ path: "analytics", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "api" ? `
            const api = async (endpoint, options) => {
              const response = await fetch(endpoint, options);
              const data = await response.json();
              if (!response.ok) throw new Error(data.error);
              return data;
            };
            export const useApiCall = () => api;
            export const isAuthenticationFailure = () => false;
          ` : path === "offline" ? `export const useOffline = () => ({
            authenticated: true, user: { sub: "alice" }, online: navigator.onLine, clearSession: () => { window.sessionCleared = true; }
          });`
            : path === "auth" ? "export const useAuth0 = () => ({ logout: async options => { window.logoutOptions = options; } });"
            : "export const reportError = () => {}; export const trackEvent = () => {}; export const trackMutation = () => {};",
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const pageErrors: Error[] = [];
      page.on("pageerror", (error) => pageErrors.push(error));
      const profile = { id: "alice", name: "Alice", email: "alice@example.test", picture: "", onboarding_completed: 1 };
      let expense = {
        id: "lunch", batch_id: "trip", name: "Lunch", amount: 10, currency: "USD",
        paid_by_id: "alice", split_type: "equal",
        split_data: { includedMemberIds: ["alice", "bob", "casey"], values: {} },
        transaction_date: "2026-12-01",
      };
      let imported: Record<string, any> | undefined;
      let completed = 0;
      let rejectCompletion = false;
      await page.route("http://issues.test/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path === "/broken.png") return route.fulfill({ status: 404, body: "" });
        if (!path.startsWith("/api/")) return route.fulfill({ contentType: "text/html", body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>
          <style>dialog.modal-open { display: block; position: fixed; inset: 5px; overflow: auto; max-height: 95vh; z-index: 20; } .modal-box { max-width: 90vw; } .hidden { display: none; } @media(min-width:768px) { .md\\:block { display: block; } .md\\:flex { display: flex; } .md\\:hidden { display: none; } } .dropdown:not([open]) > ul { display: none; } .table { border-collapse: collapse; } .modal-action { margin-top: 16px; } input,select,button { min-height: 32px; } </style>` });
        if (path === "/api/auth/login") return route.fulfill({ json: {} });
        if (path === "/api/me") return route.fulfill({ json: profile });
        if (path === "/api/me/onboarding") {
          if (rejectCompletion) return route.fulfill({ status: 503, json: { error: "Guide storage unavailable" } });
          completed++;
          profile.onboarding_completed = 1;
          return route.fulfill({ json: profile });
        }
        if (path === "/api/groups") return route.fulfill({ json: { batches: [] } });
        if (path === "/api/contacts") return route.fulfill({ json: { contacts: [], sentInvites: [] } });
        if (path === "/api/spendings/import-mapping") return route.fulfill({ json: { mapping: {} } });
        if (path === "/api/batches/trip/emojis") return route.fulfill({ json: { category: {}, tag: {} } });
        if (path === "/api/spendings/import") {
          imported = request.postDataJSON();
          return route.fulfill({ json: { imported: [] } });
        }
        if (path === "/api/spendings/lunch") {
          const body = request.postDataJSON();
          expense = { ...expense, amount: body.amount, currency: body.currency, paid_by_id: body.paidById,
            split_type: body.splitType, split_data: body.splitData };
          return route.fulfill({ json: expense });
        }
        if (path === "/api/spendings") return route.fulfill({ json: { spendings: [expense], categories: [], tags: [] } });
        throw new Error(`Unexpected request: ${request.method()} ${path}`);
      });
      await page.goto("http://issues.test/groups/trip");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      if (width === 1280) {
        const payer = page.locator("tbody details").first();
        await payer.locator("summary").click();
        await payer.getByRole("button", { name: "Bob", exact: true }).click();
        await expect(payer).not.toHaveAttribute("open", "");
        await expect(payer.locator("summary")).toBeFocused();
        await expect.poll(() => expense.paid_by_id).toBe("bob");
        await payer.locator("summary").press("Enter");
        await payer.getByRole("button", { name: "Bob", exact: true }).press("Enter");
        await expect(payer).not.toHaveAttribute("open", "");
      }
      await page.getByRole("button", { name: /^Split:/ }).first().press("Enter");
      const split = page.getByRole("dialog", { name: "Advanced split" });
      assert.deepEqual(pageErrors, []);
      await expect(split).toBeVisible();
      const mode = split.locator("select").filter({ has: page.locator('option[value="percent"]') });
      await mode.selectOption("percent");
      const shares = split.getByRole("spinbutton");
      await expect(shares.nth(0)).toHaveValue("33.34");
      await expect(shares.nth(1)).toHaveValue("33.33");
      await expect(split.getByRole("button", { name: "Save split" })).toBeEnabled();
      await shares.nth(0).fill("20");
      await expect(split.getByRole("button", { name: "Save split" })).toBeDisabled();
      await shares.nth(0).fill("33.34");
      await mode.selectOption("amount");
      await expect(shares.nth(0)).toHaveValue("3.34");
      await split.getByRole("combobox").first().selectOption("CAD");
      await shares.nth(0).fill("4");
      await shares.nth(1).fill("3");
      await shares.nth(2).fill("3");
      await split.getByRole("checkbox").nth(2).uncheck();
      await expect(shares.nth(0)).toHaveValue("4");
      await expect(split.getByRole("status")).toContainText("Remaining: 3.00 CAD");
      await split.getByRole("checkbox").nth(2).check();
      await split.getByRole("button", { name: "Save split" }).click();
      await expect.poll(() => expense.currency).toBe("CAD");
      assert.deepEqual(expense.split_data.values, { alice: 4, bob: 3, casey: 3 });
      await page.getByRole("button", { name: /^Split:/ }).first().press("Enter");
      await expect(split.getByRole("spinbutton").nth(0)).toHaveValue("4");
      await expect(split.getByRole("spinbutton").nth(1)).toHaveValue("3");
      await split.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.locator('input[type="file"]').setInputFiles({
        name: "bank.csv", mimeType: "text/csv",
        buffer: Buffer.from("Amount,Date,Split People\n12,03/04,\n10,,Alice;Casey\n"),
      });
      const importer = page.getByRole("dialog", { name: "Import transactions from CSV" });
      await importer.getByLabel("CSV date format").selectOption("month-first");
      const participants = importer.getByRole("group", { name: "Default participants" });
      await participants.getByRole("button", { name: "Clear participants" }).click();
      await expect(importer.getByRole("button", { name: "Import", exact: true })).toBeDisabled();
      await participants.getByRole("checkbox", { name: "Bob", exact: true }).check();
      await expect(importer.getByRole("table").locator("tbody tr").nth(0)).toContainText("Bob (equal)");
      await expect(importer.getByRole("table").locator("tbody tr").nth(1)).toContainText("Alice (equal); Casey (equal)");
      await importer.getByRole("button", { name: "Import", exact: true }).click();
      await expect.poll(() => imported).toBeTruthy();
      assert.deepEqual(imported!.defaultMemberIds, ["bob"]);
      assert.equal(imported!.rows[0].transactionDate.slice(5), "03-04");
      assert.equal(imported!.rows[1].transactionDate, imported!.dateOptions.referenceDate);
      profile.onboarding_completed = 0;
      await page.goto("http://issues.test/invites/group/token");
      await expect(page.getByText("Confirm invitation", { exact: true })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.goto("http://issues.test/");
      const guide = page.getByRole("dialog", { name: "Welcome to Open Expense Splitter" });
      await expect(guide).toBeVisible();
      assert.equal(await guide.evaluate((element) => element.matches(":modal")), true);
      await page.keyboard.press("Tab");
      assert.equal(await guide.evaluate((element) => element.contains(document.activeElement)), true);
      await guide.getByRole("button", { name: "Next", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Back", exact: true }).click();
      rejectCompletion = true;
      await guide.getByRole("button", { name: "Skip guide" }).click();
      await expect(guide.getByRole("alert")).toHaveText("Guide storage unavailable");
      rejectCompletion = false;
      await page.keyboard.press("Escape");
      await expect(guide).toHaveCount(0);
      assert.equal(completed, 1);
      await page.reload();
      await expect(page.getByRole("img", { name: "Broken image", exact: true })).toBeVisible();
      await expect(page.getByRole("img", { name: "Broken image", exact: true }).locator("img")).toHaveCount(0);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      if (width === 390) await page.getByRole("button", { name: "Open main menu" }).click();
      const profileMenu = page.locator("details").filter({ has: page.locator("summary", { hasText: "Alice" }) }).first();
      await profileMenu.locator("summary").click();
      await profileMenu.getByRole("button", { name: "Getting started guide" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      for (let step = 0; step < 3; step++) await page.getByRole("dialog").getByRole("button", { name: "Next", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Done", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      if (width === 390) await expect(page.getByRole("button", { name: "Open main menu" })).toBeFocused();
      else await expect(page.getByLabel("User profile menu for Alice")).toBeFocused();
      assert.equal(completed, 1);
      await expect(page.locator("footer")).toHaveCount(0);
      if (width === 390) await page.getByRole("button", { name: "Open main menu" }).click();
      await profileMenu.locator("summary").click();
      await profileMenu.getByRole("button", { name: "About", exact: true }).click();
      await expect(page.getByRole("heading", { name: "About Open Expense Splitter" })).toBeVisible();
      const creator = page.getByRole("region", { name: "Loïc Bellemare-Alford", exact: true });
      await expect(creator).toContainText("the creator of Open Expense Splitter");
      await expect(creator.getByRole("link", { name: "Visit my personal website" })).toHaveAttribute("href",
        "https://loicbellemarealford.ca/");
      await expect(page.getByRole("region", { name: "My other open source projects" }).getByRole("link")).toHaveCount(4);
      await expect(page.getByRole("navigation", { name: "Social profiles" }).getByRole("link", { name: "Pixelfed" })).toHaveAttribute("href",
        "https://pixelfed.social/loic.ba");
      await expect(page.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
      await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
      await expect(page.getByRole("link", { name: "Feature requests" })).toHaveAttribute("href",
        "https://github.com/loic294/open-expense-splitter/discussions/categories/feature-requests");
      if (width === 390) await page.getByRole("button", { name: "Open main menu" }).click();
      await profileMenu.locator("summary").click();
      await profileMenu.getByRole("button", { name: "Logout", exact: true }).click();
      assert.deepEqual(await page.evaluate(() => ({
        options: (window as unknown as { logoutOptions: unknown }).logoutOptions,
        cleared: (window as unknown as { sessionCleared: boolean }).sessionCleared,
      })), { options: { logoutParams: { returnTo: "https://openexpensesplitter.com" } }, cleared: true });
      await page.evaluate(() => Object.defineProperty(navigator, "onLine", { value: false, configurable: true }));
      if (width === 390) await page.getByRole("button", { name: "Open main menu" }).click();
      await profileMenu.locator("summary").click();
      await profileMenu.getByRole("button", { name: "About", exact: true }).click();
      if (width === 390) await page.getByRole("button", { name: "Open main menu" }).click();
      await profileMenu.locator("summary").click();
      await profileMenu.getByRole("button", { name: "Logout", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
      assert.deepEqual(await page.evaluate(() => (window as unknown as { logoutOptions: unknown }).logoutOptions),
        { logoutParams: { returnTo: "https://openexpensesplitter.com" }, openUrl: false });
      assert.deepEqual(pageErrors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
