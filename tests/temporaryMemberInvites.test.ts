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
        build.onResolve({ filter: /components\/(ColumnVisibilityCard|CategoryTagEmojiCard|GroupFormCard|ThemeSettingsCard)$/ }, () =>
          ({ path: "card", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "context" ? `
            const members = [
              { id: "alex", name: "Alex", temporary_email: "alex@example.test", email: "ignored@example.test", is_temporary: 1 },
              { id: "blair", name: "Blair", email: "", is_temporary: 1 },
              { id: "casey", name: "Casey", email: "casey@example.test", is_temporary: 1 }
            ];
            export const useAppData = () => ({
              availableUsers: [],
              getGroupById: () => ({ id: "trip", name: "Trip", canEdit: true, members }),
              createPlatformInvite: async (email) => {
                const response = await fetch("/api/contacts/invites", {
                  method: "POST", body: JSON.stringify({ email })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                return data;
              }
            });
          ` : path === "api"
            ? `const api = async () => ({ categories: [], tags: [] }); export const useApiCall = () => api;`
            : `export default function Card() { return null; }`,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const requests: { email?: string }[] = [];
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
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text: string) => localStorage.setItem("copied", text) },
        configurable: true,
      });
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const section = page.getByRole("region", { name: "Replace temporary members" });
    await section.getByRole("button", { name: "Create invite link for Alex", exact: true }).click();
    const alexLink = section.getByRole("textbox", { name: "Invite link for Alex", exact: true });
    await expect(alexLink).toHaveValue("https://example.test/invites/platform/token-1");
    assert.deepEqual(requests, [{ email: "alex@example.test" }]);
    assert.equal(await page.evaluate(() => localStorage.getItem("copied")), await alexLink.inputValue());
    await section.getByRole("button", { name: "Copy invite link for Alex", exact: true }).click();
    await expect(section.getByRole("button", { name: "Copy invite link for Alex", exact: true })).toBeEnabled();
    assert.equal(requests.length, 1, "Copying must reuse the generated invite");

    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => { throw new Error("Clipboard denied"); } },
      configurable: true,
    }));
    await section.getByRole("button", { name: "Create invite link for Blair", exact: true }).click();
    await expect(section.getByText("Could not copy the invite link. Copy it from the field below.")).toBeVisible();
    await expect(section.getByRole("textbox", { name: "Invite link for Blair", exact: true }))
      .toHaveValue("https://example.test/invites/platform/token-2");
    assert.deepEqual(requests[1], {}, "Members without email get unlocked platform invites");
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
    assert.deepEqual(requests[3], { email: "casey@example.test" });
    await expect(section.getByRole("button", { name: "Replace", exact: true })).toHaveCount(3);
  } finally {
    await browser.close();
  }
});
