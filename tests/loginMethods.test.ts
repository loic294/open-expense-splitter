import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

test("the homepage opens a dedicated login page and each choice selects its Auth0 connection", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { BrowserRouter, Routes, Route } from "react-router-dom";
        import HomePage from "./client/src/pages/HomePage";
        import LoginPage from "./client/src/pages/LoginPage";
        createRoot(document.getElementById("root")).render(
          <BrowserRouter><Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes></BrowserRouter>
        );
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    loader: { ".svg": "dataurl" }, define: { "import.meta.env": "{}" },
    plugins: [{
      name: "login-fixture",
      setup(build) {
        build.onResolve({ filter: /^@auth0\/auth0-react$/ }, (args) =>
          ({ path: args.path, namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `export const useAuth0 = () => ({
            loginWithRedirect: async (options) => { window.loginOptions = options; }
          });`,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("http://login.test/**", (route) => route.fulfill({
      contentType: "text/html",
      body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>`,
    }));
    await page.goto("http://login.test/");
    await page.getByRole("link", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL("http://login.test/login");
    const methods = page.getByRole("group", { name: "Sign-in methods" });
    await expect(methods.getByRole("button").first()).toHaveText("Login with one-time password");
    await expect(methods.getByRole("button").first()).toHaveClass(/btn-primary/);
    await expect(methods.getByRole("separator")).toHaveText("Or continue with");
    assert.equal(await methods.getByRole("separator").evaluate((element) =>
      element.previousElementSibling?.textContent === "Login with passkey" &&
      element.nextElementSibling?.textContent === "Login with Gmail"), true);
    await expect(page.locator("footer")).toHaveCount(0);
    for (const [label, connection] of [
      ["Login with passkey", "Username-Password-Authentication"],
      ["Login with one-time password", "email"],
      ["Login with Gmail", "google-oauth2"],
    ]) {
      await page.goto("http://login.test/login?returnTo=%2Fgroups%2Ftrip");
      await page.getByRole("button", { name: label, exact: true }).click();
      const options = await page.evaluate(() =>
        (window as unknown as { loginOptions: { authorizationParams: Record<string, string>; appState: { returnTo: string } } }).loginOptions);
      assert.equal(options.authorizationParams.connection, connection);
      assert.equal(options.authorizationParams.login_hint, undefined);
      assert.equal(options.appState.returnTo, "/groups/trip");
    }
    await page.goto("http://login.test/login?returnTo=https://external.test");
    await page.getByRole("button", { name: "Login with Gmail" }).click();
    assert.equal(await page.evaluate(() =>
      (window as unknown as { loginOptions: { appState: { returnTo: string } } }).loginOptions.appState.returnTo), "/");
  } finally {
    await browser.close();
  }
});

test("signed-out app routes open login and preserve the original destination", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { BrowserRouter, Routes, Route } from "react-router-dom";
        import AuthGuard from "./client/src/components/AuthGuard";
        import LoginPage from "./client/src/pages/LoginPage";
        createRoot(document.getElementById("root")).render(
          <BrowserRouter><Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<AuthGuard />}>
              <Route path="/" element={<h1>Groups</h1>} />
              <Route path="/groups/trip" element={<h1>Trip</h1>} />
            </Route>
          </Routes></BrowserRouter>
        );`,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    loader: { ".svg": "dataurl" }, define: { "import.meta.env": JSON.stringify({ VITE_LOGIN_VARIANT: "login" }) },
    plugins: [{
      name: "signed-out-fixture",
      setup(build) {
        build.onResolve({ filter: /^@auth0\/auth0-react$|offline\/context$/ }, (args) => ({ path: args.path, namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "@auth0/auth0-react"
            ? `export const useAuth0 = () => ({ isLoading: false, loginWithRedirect: async options => { window.loginOptions = options; } });`
            : `export const useOffline = () => ({ authenticated: false, online: true });`,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("http://login.test/**", route => route.fulfill({
      contentType: "text/html", body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>`,
    }));
    await page.goto("http://login.test/");
    await expect(page).toHaveURL("http://login.test/login");
    await expect(page.getByRole("button", { name: "Login with one-time password" })).toBeVisible();
    await page.goto("http://login.test/groups/trip?tab=expenses#recent");
    await expect(page).toHaveURL("http://login.test/login?returnTo=%2Fgroups%2Ftrip%3Ftab%3Dexpenses%23recent");
    await page.getByRole("button", { name: "Login with one-time password" }).click();
    assert.equal(await page.evaluate(() =>
      (window as unknown as { loginOptions: { appState: { returnTo: string } } }).loginOptions.appState.returnTo),
    "/groups/trip?tab=expenses#recent");
  } finally { await browser.close(); }
});

test("account linking requires both proofs, verified email and passkey use, and protects existing expense accounts", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import LoginMethodsCard from "./client/src/components/LoginMethodsCard";
        import { prepareAccountLink, completeAccountLink } from "./client/src/utils/accountLinking";
        createRoot(document.getElementById("root")).render(<LoginMethodsCard />);
        window.link = async () => {
          const session = await prepareAccountLink("email|original");
          if (window.scenario === "expired") session.expiresAt = 0;
          return completeAccountLink(session, window.scenario.startsWith("passkey") ? "passkey" : "google");
        };
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: {
      "import.meta.env": JSON.stringify({ VITE_AUTH0_DOMAIN: "auth.example.test", VITE_AUTH0_CLIENT_ID: "spa" }),
    },
    plugins: [{
      name: "linking-fixture",
      setup(build) {
        build.onResolve({ filter: /^@auth0\/auth0-spa-js$|^@auth0\/auth0-react$|offline\/context$|^\.\.\/api$/ }, (args) =>
          ({ path: args.path, namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: path === "@auth0/auth0-spa-js" ? `
            let count = 0;
            export class Auth0Client {
              constructor(options) { this.primary = count++ === 0; window.clients.push(options); }
              async loginWithPopup(options) { window.prompts.push(options.authorizationParams); }
              async getIdTokenClaims() {
                return this.primary
                  ? { sub: window.scenario === "wrong-primary" ? "email|wrong" : "email|original" }
                  : {
                    sub: "google-oauth2|secondary", __raw: "secondary-proof",
                    email_verified: window.scenario !== "unverified",
                    "https://open-expense-splitter.loicba.me/passkey-authenticated": window.scenario === "passkey-success"
                  };
              }
              async getTokenSilently(options) {
                if (options.authorizationParams.audience !== "https://auth.example.test/api/v2/") {
                  throw new Error("Missing Management API audience");
                }
                return "primary-proof";
              }
            }
          ` : path === "@auth0/auth0-react" ? `
            export const useAuth0 = () => ({ user: { sub: "email|original" } });
          ` : path.endsWith("offline/context") ? `
            export const useOffline = () => ({ online: true });
          ` : `
            export class ApiRequestError extends Error { constructor(status) { super(); this.status = status; } }
            export const callApi = async (endpoint, options) => {
              window.profileChecks.push({endpoint, token: options.token});
              if (window.scenario !== "existing-profile") throw new ApiRequestError(window.scenario === "api-error" ? 500 : 404);
              return { id: "secondary-expense-account" };
            };
          `,
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    for (const [scenario, succeeds] of [
      ["success", true], ["wrong-primary", false], ["unverified", false],
      ["passkey-password-only", false], ["passkey-success", true],
      ["existing-profile", false], ["api-error", false], ["expired", false],
      ["management-error", false], ["ui-success", true],
    ] as const) {
      const page = await browser.newPage();
      let links = 0;
      await page.route("https://auth.example.test/**", (route) => {
        links++;
        assert.equal(route.request().url(), "https://auth.example.test/api/v2/users/email%7Coriginal/identities");
        assert.equal(route.request().headers().authorization, "Bearer primary-proof");
        assert.deepEqual(route.request().postDataJSON(), { link_with: "secondary-proof" });
        return route.fulfill(scenario === "management-error"
          ? { status: 403, json: { error: "access_denied" } }
          : { json: [{ provider: "email" }, { provider: "google-oauth2" }] });
      });
      await page.route("http://login.test/**", (route) => route.fulfill({
        contentType: "text/html",
        body: `<div id="root"></div><script>
          window.scenario = ${JSON.stringify(scenario)};
          window.clients = []; window.prompts = []; window.profileChecks = [];
          ${bundle.outputFiles[0].text}
        </script>`,
      }));
      await page.goto("http://login.test/");
      if (scenario === "ui-success") {
        await page.getByRole("button", { name: "Add Gmail account" }).click();
        await expect(page.getByText("Current account verified.", { exact: false })).toBeVisible();
        await page.getByRole("button", { name: "Continue with Gmail" }).click();
        await expect(page.getByRole("status")).toContainText("Login method added");
      }
      const result = await page.evaluate(async () => {
        if ((window as unknown as { scenario: string }).scenario === "ui-success") return true;
        try {
          await (window as unknown as { link: () => Promise<void> }).link();
          return true;
        } catch {
          return false;
        }
      });
      assert.equal(result, succeeds, scenario);
      assert.equal(links, succeeds || scenario === "management-error" ? 1 : 0, scenario);
      const prompts = await page.evaluate(() =>
        (window as unknown as { prompts: { prompt: string; max_age: number }[] }).prompts);
      assert.ok(prompts.every((entry) => entry.prompt === "login" && entry.max_age === 0));
      const clients = await page.evaluate(() =>
        (window as unknown as { clients: { cacheLocation: string }[] }).clients);
      assert.ok(clients.every((entry) => entry.cacheLocation === "memory"));
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("the Auth0 Action attests passkey authentication, not password or social login", async () => {
  const action = createRequire(import.meta.url)("../server/auth0/login-methods.cjs");
  for (const methods of [undefined, [{ name: "pwd" }], [{ name: "federated" }], [{ name: "passkey" }]]) {
    let attested: unknown;
    await action.onExecutePostLogin(
      { authentication: { methods } },
      { idToken: { setCustomClaim: (_name: string, value: unknown) => { attested = value; } } },
    );
    assert.equal(attested, methods?.some((entry) => entry.name === "passkey") === true);
  }
});
