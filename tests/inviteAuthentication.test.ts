import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

test("signed-out invite recipients can log in or sign up, return, and explicitly accept", async () => {
  const browser = await chromium.launch();
  try {
    for (const variant of ["home", "login"]) {
      const bundle = await build({
        stdin: {
          contents: `
            import React from "react";
            import { createRoot } from "react-dom/client";
            import { BrowserRouter, Routes, Route } from "react-router-dom";
            import { Auth0ProviderWrapper } from "./client/src/Auth0Provider";
            import AuthGuard from "./client/src/components/AuthGuard";
            import PlatformInviteConfirmPage from "./client/src/pages/PlatformInviteConfirmPage";
            import GroupInviteConfirmPage from "./client/src/pages/GroupInviteConfirmPage";
            createRoot(document.getElementById("root")).render(
              <Auth0ProviderWrapper>
                <BrowserRouter>
                  <Routes>
                    <Route element={<AuthGuard />}>
                      <Route path="/" element={<h1>Dashboard</h1>} />
                      <Route path="/invites/platform/:token" element={<PlatformInviteConfirmPage />} />
                      <Route path="/invites/group/:token" element={<GroupInviteConfirmPage />} />
                      <Route path="/groups/trip" element={<h1>Trip dashboard</h1>} />
                    </Route>
                  </Routes>
                </BrowserRouter>
              </Auth0ProviderWrapper>
            );
          `,
          resolveDir: process.cwd(),
          loader: "tsx",
        },
        bundle: true,
        write: false,
        format: "iife",
        jsx: "automatic",
        loader: { ".svg": "dataurl" },
        define: {
          "import.meta.env": JSON.stringify({
            VITE_LOGIN_VARIANT: variant,
            VITE_AUTH0_DOMAIN: "auth.example.test",
            VITE_AUTH0_CLIENT_ID: "test-client",
          }),
        },
        plugins: [{
          name: "invite-auth-fixture",
          setup(build) {
            build.onResolve({ filter: /^@auth0\/auth0-react$|offline\/context$|context\/AppDataContext$|^\.\.\/api$/ }, (args) =>
              ({ path: args.path, namespace: "fixture" }));
            build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
              resolveDir: process.cwd(),
              contents: path === "@auth0/auth0-react" ? `
                import { useEffect } from "react";
                export function Auth0Provider(props) {
                  useEffect(() => {
                    window.finishLogin = (appState) => {
                      sessionStorage.setItem("authenticated", "true");
                      window.history.replaceState(null, "", "/?code=callback&state=fixture");
                      if (props.onRedirectCallback) props.onRedirectCallback(appState);
                      else window.location.replace("/");
                    };
                  }, [props.onRedirectCallback]);
                  return props.children;
                }
                export const useAuth0 = () => ({
                  isLoading: false,
                  loginWithRedirect: async (options) => {
                    sessionStorage.setItem("loginOptions", JSON.stringify(options || {}));
                  }
                });
              ` : path.endsWith("offline/context") ? `
                export const useOffline = () => ({
                  authenticated: sessionStorage.getItem("authenticated") === "true",
                  online: true
                });
              ` : path.endsWith("AppDataContext") ? `
                const accept = async (token) => {
                  sessionStorage.setItem("accepted", token);
                  return { groupId: "trip" };
                };
                export const useAppData = () => ({
                  acceptPlatformInvite: accept, acceptGroupInvite: accept
                });
              ` : `
                const api = async (endpoint) => (await fetch(endpoint)).json();
                export const useApiCall = () => api;
              `,
            }));
          },
        }],
      });
      for (const type of ["platform", "group"]) {
        for (const action of ["Login with one-time password", "Create account"]) {
          const page = await browser.newPage();
          const invitePath = `/invites/${type}/invite-token?source=email#accept`;
          let detailRequests = 0;
          await page.route("http://invite-auth.test/**", (route) => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname.startsWith("/api/")) {
              detailRequests++;
              return route.fulfill({ json: {
                inviter_name: "Alex", inviter_email: "alex@example.test",
                group_id: "trip", group_name: "Trip", group_emoji: "T",
                email: null, status: "pending",
              } });
            }
            return route.fulfill({
              contentType: "text/html",
              body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>`,
            });
          });
          await page.goto(`http://invite-auth.test${invitePath}`);
          await expect(page.getByRole("heading", { name: /invitation/i })).toBeVisible();
          assert.equal(new URL(page.url()).pathname, `/invites/${type}/invite-token`);
          assert.equal(detailRequests, 0, "Invite details require authentication");
          await page.getByRole("button", { name: action, exact: true }).click();
          const options = await page.evaluate(() =>
            JSON.parse(sessionStorage.getItem("loginOptions")!));
          assert.equal(options.appState.returnTo, invitePath);
          assert.equal(options.authorizationParams.connection, "email");
          assert.equal(options.authorizationParams?.screen_hint, action === "Create account" ? "signup" : undefined);
          await page.evaluate((state) => {
            (window as unknown as { finishLogin: (state: unknown) => void }).finishLogin(state);
          }, options.appState);
          await expect(page.getByRole("button", { name: "Accept invite", exact: true })).toBeEnabled();
          assert.equal(new URL(page.url()).pathname, `/invites/${type}/invite-token`);
          assert.equal(await page.evaluate(() => sessionStorage.getItem("accepted")), null);
          await page.getByRole("button", { name: "Accept invite", exact: true }).click();
          await expect.poll(() => page.evaluate(() => sessionStorage.getItem("accepted"))).toBe("invite-token");
          await page.close();
        }
      }
      const page = await browser.newPage();
      await page.route("http://invite-auth.test/**", (route) => route.fulfill({
        contentType: "text/html",
        body: `<div id="root"></div><script>${bundle.outputFiles[0].text}</script>`,
      }));
      await page.goto("http://invite-auth.test/");
      await page.waitForFunction(() => "finishLogin" in window);
      await page.evaluate(() => {
        (window as unknown as { finishLogin: (state: unknown) => void })
          .finishLogin({ returnTo: "https://external.test/" });
      });
      await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      assert.equal(new URL(page.url()).origin, "http://invite-auth.test");
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
