import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

test("group settings create per-member platform invites and retain links after clipboard failures", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { MemoryRouter, Routes, Route } from "react-router-dom";
        import GroupEditPage from "./client/src/pages/GroupEditPage";
        createRoot(document.getElementById("root")).render(
          <MemoryRouter initialEntries={["/groups/trip/settings"]}>
            <Routes><Route path="/groups/:groupId/settings" element={<GroupEditPage />} /></Routes>
          </MemoryRouter>
        );
      `,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    plugins: [{
      name: "group-settings-fixture",
      setup(build) {
        build.onResolve({ filter: /context\/AppDataContext$/ }, () =>
          ({ path: "context", namespace: "fixture" }));
        build.onResolve({ filter: /^\.\.\/api$/ }, () =>
          ({ path: "api", namespace: "fixture" }));
        build.onResolve({ filter: /(components\/(ColumnVisibilityCard|CategoryTagEmojiCard|ThemeSettingsCard)|\.\/EmojiPickerField)$/ }, () =>
          ({ path: "card", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "context" ? `
            const members = [
              { id: "alex", name: "Alex", temporary_email: "alex@example.test", email: "ignored@example.test", is_temporary: 1 },
              { id: "blair", name: "Blair", email: "", is_temporary: 1 },
              { id: "casey", name: "Casey", email: "casey@example.test", is_temporary: 1 }
            ];
            export const useAppData = () => ({
              availableUsers: [{ id: "contact", name: "Known friend", email: "friend@example.test" }],
              getGroupById: () => ({ id: "trip", name: "Trip", canEdit: true, members }),
              saveGroup: async (form) => localStorage.setItem("savedForm", JSON.stringify(form)),
              refreshGroups: async () => {},
              createPlatformInvite: async (email, temporaryMemberId) => {
                const response = await fetch("/api/contacts/invites", {
                  method: "POST", body: JSON.stringify({ email, temporaryMemberId })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                return data;
              }
            });
          ` : path === "api"
            ? `const api = async (endpoint, options) => {
                if (options?.method === "POST") localStorage.setItem("replacement", JSON.stringify({ endpoint, ...options }));
                return { categories: [], tags: [] };
              }; export const useApiCall = () => api;`
            : `export default function Card() { return null; }`,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const requests: { email?: string; temporaryMemberId?: string }[] = [];
    let failInvite = false;
    await page.route("http://invites.test/**", async (route) => {
      if (new URL(route.request().url()).pathname === "/") {
        return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
      }
      assert.equal(new URL(route.request().url()).pathname, "/api/contacts/invites");
      assert.equal(route.request().method(), "POST");
      requests.push(route.request().postDataJSON());
      return route.fulfill(failInvite
        ? { status: 503, json: { error: "Invitation service unavailable" } }
        : { json: { id: `invite-${requests.length}`, inviteUrl: `https://example.test/invites/platform/token-${requests.length}` } });
    });
    await page.goto("http://invites.test");
    await page.evaluate(`(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text) => localStorage.setItem("copied", text) },
        configurable: true,
      });
    })()`);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const section = page.getByRole("region", { name: "Members", exact: true });
    await expect(page.getByRole("heading", { name: "Replace temporary members" })).toHaveCount(0);
    await expect(page.getByText("Invite by email", { exact: true })).toHaveCount(0);
    await expect(section.getByRole("group", { name: "Temporary members", exact: true })).toHaveCount(1);
    await section.getByRole("checkbox", { name: "Known friend (friend@example.test)" }).check();
    await section.getByRole("button", { name: "Create invite link for Alex", exact: true }).click();
    const alexLink = section.getByRole("textbox", { name: "Invite link for Alex", exact: true });
    await expect(alexLink).toHaveValue("https://example.test/invites/platform/token-1");
    assert.deepEqual(requests, [{ email: "alex@example.test", temporaryMemberId: "alex" }]);
    assert.equal(await page.evaluate(() => localStorage.getItem("copied")), await alexLink.inputValue());
    await section.getByRole("button", { name: "Copy invite link for Alex", exact: true }).click();
    await expect(section.getByRole("button", { name: "Copy invite link for Alex", exact: true })).toBeEnabled();
    assert.equal(requests.length, 1, "Copying must reuse the generated invite");

    await page.evaluate(`Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => { throw new Error("Clipboard denied"); } },
      configurable: true,
    })`);
    await section.getByRole("button", { name: "Create invite link for Blair", exact: true }).click();
    await expect(section.getByText("Could not copy the invite link. Copy it from the field below.")).toBeVisible();
    await expect(section.getByRole("textbox", { name: "Invite link for Blair", exact: true }))
      .toHaveValue("https://example.test/invites/platform/token-2");
    assert.deepEqual(requests[1], { temporaryMemberId: "blair" }, "Email-less invites identify the specific member");
    await section.getByRole("button", { name: "Copy invite link for Blair", exact: true }).click();
    await expect(section.getByRole("button", { name: "Copy invite link for Blair", exact: true })).toBeEnabled();
    assert.equal(requests.length, 2, "Clipboard failures must not create duplicate invites");

    failInvite = true;
    await section.getByRole("button", { name: "Create invite link for Casey", exact: true }).click();
    await expect(section.getByText("Invitation service unavailable")).toBeVisible();
    await expect(section.getByRole("textbox", { name: "Invite link for Casey", exact: true })).toHaveCount(0);
    failInvite = false;
    await section.getByRole("button", { name: "Create invite link for Casey", exact: true }).click();
    await expect(section.getByRole("textbox", { name: "Invite link for Casey", exact: true }))
      .toHaveValue("https://example.test/invites/platform/token-4");
    assert.deepEqual(requests[3], { email: "casey@example.test", temporaryMemberId: "casey" });
    await expect(section.getByRole("button", { name: "Replace", exact: true })).toHaveCount(3);
    await section.getByRole("combobox", { name: "Replacement contact for Alex", exact: true }).selectOption("contact");
    await section.getByRole("button", { name: "Replace", exact: true }).first().click();
    await expect(section.getByText("Temporary member replaced successfully.")).toBeVisible();
    const replacement = JSON.parse((await page.evaluate(() => localStorage.getItem("replacement")))!);
    assert.equal(replacement.endpoint, "/api/groups/trip/temporary-members/alex/replace");
    assert.deepEqual(JSON.parse(replacement.body), { userId: "contact" });
    await section.getByRole("textbox", { name: "Temporary member display name", exact: true }).fill("New member");
    await section.getByRole("button", { name: "Add", exact: true }).click();
    await expect(section.getByRole("button", { name: "Create invite link for New member", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Update group", exact: true }).click();
    const savedForm = JSON.parse((await page.evaluate(() => localStorage.getItem("savedForm")))!);
    assert.deepEqual(savedForm.memberIds, ["contact"]);
    assert.equal(savedForm.temporaryMembers.length, 4);
    assert.equal("inviteEmails" in savedForm, false);
  } finally {
    await browser.close();
  }
});
