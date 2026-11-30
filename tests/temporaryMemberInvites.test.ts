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
        import GroupCreatePage from "./client/src/pages/GroupCreatePage";
        createRoot(document.getElementById("root")).render(
          <MemoryRouter initialEntries={[location.pathname === "/new" ? "/groups/new" : "/groups/trip/settings"]}>
            <Routes>
              <Route path="/groups/new" element={<GroupCreatePage />} />
              <Route path="/groups/:groupId/settings" element={<GroupEditPage />} />
            </Routes>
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
          resolveDir: process.cwd(),
          contents: path === "context" ? `
            import { useState } from "react";
            const members = [
              { id: "alex", name: "Alex", temporary_email: "alex@example.test", email: "ignored@example.test", is_temporary: 1 },
              { id: "blair", name: "Blair", email: "", is_temporary: 1 },
              { id: "casey", name: "Casey", email: "casey@example.test", is_temporary: 1 }
            ];
            export const useAppData = () => {
              const [group, setGroup] = useState({ id: "trip", name: "Trip", emoji: "T", canEdit: true, members });
              return {
              groups: [group],
              availableUsers: [{ id: "contact", name: "Known friend", email: "friend@example.test" }],
              getGroupById: () => group,
              saveGroup: async (form) => {
                localStorage.setItem("savedForm", JSON.stringify(form));
                const response = await fetch("/api/groups/trip", {
                  method: "PATCH", body: JSON.stringify(form)
                });
                const saved = await response.json();
                if (!response.ok) throw new Error(saved.error);
                setGroup(saved);
              },
              refreshGroups: async () => {},
              createPlatformInvite: async (email, temporaryMemberId) => {
                const response = await fetch("/api/contacts/invites", {
                  method: "POST", body: JSON.stringify({ email, temporaryMemberId })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                return data;
              }
            }; };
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
    let failSave = false;
    const savedGroups: { name: string; memberIds: string[]; temporaryMembers: { id?: string; name: string; email: string }[] }[] = [];
    await page.route("http://invites.test/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/" || path === "/new") {
        return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
      }
      if (path === "/api/groups/trip") {
        assert.equal(route.request().method(), "PATCH");
        const form = route.request().postDataJSON();
        savedGroups.push(form);
        return route.fulfill(failSave
          ? { status: 503, json: { error: "Could not save members" } }
          : { json: {
              id: "trip", name: form.name, emoji: form.emoji, canEdit: true,
              members: [
                ...form.memberIds.map((id: string) => ({ id, name: "Known friend", email: "friend@example.test" })),
                ...form.temporaryMembers.map((member: { id?: string; name: string; email: string }, index: number) =>
                  ({ ...member, id: member.id || `saved-temp-${index}`, is_temporary: 1 })),
              ],
            } });
      }
      assert.equal(path, "/api/contacts/invites");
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
    const details = page.locator("section").filter({ has: page.getByRole("heading", { name: "Update group", exact: true }) });
    await expect(details.getByRole("button", { name: "Update group", exact: true })).toBeVisible();
    await expect(details.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
    await expect(section.getByRole("button", { name: "Update group", exact: true })).toHaveCount(0);
    const groupName = details.getByRole("group", { name: "Group name", exact: true }).getByRole("textbox");
    await groupName.fill("Unsaved trip name");
    await section.getByRole("checkbox", { name: "Known friend (friend@example.test)" }).check();
    await expect(section.getByText("Members saved.", { exact: true })).toBeVisible();
    assert.equal(savedGroups[0].name, "Trip", "Membership saves must not persist unsaved group details");
    await expect(groupName).toHaveValue("Unsaved trip name");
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
    await expect(section.getByRole("button", { name: "Create invite link for New member", exact: true })).toBeVisible();
    assert.equal(savedGroups.at(-1)!.temporaryMembers.length, 4);
    assert.equal(savedGroups.at(-1)!.name, "Trip");
    await expect(groupName).toHaveValue("Unsaved trip name");
    await section.getByRole("button", { name: "Create invite link for New member", exact: true }).click();
    await expect(section.getByRole("textbox", { name: "Invite link for New member", exact: true })).toBeVisible();
    assert.equal(requests.at(-1)!.temporaryMemberId, "saved-temp-3", "New members must use the server-saved identifier");
    await section.getByText("New member", { exact: true }).locator("..")
      .getByRole("button", { name: "Remove", exact: true }).click();
    await expect(section.getByRole("button", { name: "Copy invite link for New member", exact: true })).toHaveCount(0);
    assert.equal(savedGroups.at(-1)!.temporaryMembers.length, 3);
    const contact = section.getByRole("checkbox", { name: "Known friend (friend@example.test)" });
    failSave = true;
    await contact.uncheck();
    await expect(section.getByText("Could not save members", { exact: true })).toBeVisible();
    await expect(contact).toBeChecked();
    await expect(groupName).toHaveValue("Unsaved trip name");
    failSave = false;
    await contact.uncheck();
    await expect(section.getByText("Members saved.", { exact: true })).toBeVisible();
    assert.deepEqual(savedGroups.at(-1)!.memberIds, []);
    await page.getByRole("button", { name: "Update group", exact: true }).click();
    await expect(details.getByText("Group updated", { exact: true })).toBeVisible();
    const savedForm = JSON.parse((await page.evaluate(() => localStorage.getItem("savedForm")))!);
    assert.equal(savedForm.name, "Unsaved trip name");
    assert.deepEqual(savedForm.memberIds, []);
    assert.equal(savedForm.temporaryMembers.length, 3);
    assert.equal("inviteEmails" in savedForm, false);

    const savesBeforeCreate = savedGroups.length;
    await page.goto("http://invites.test/new");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.getByRole("textbox", { name: "Temporary member display name", exact: true }).fill("Draft member");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Draft member", { exact: true })).toBeVisible();
    assert.equal(savedGroups.length, savesBeforeCreate, "New group membership stays a draft until Create group");
  } finally {
    await browser.close();
  }
});
