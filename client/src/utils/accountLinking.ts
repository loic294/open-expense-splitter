import { Auth0Client } from "@auth0/auth0-spa-js";
import { ApiRequestError, callApi } from "../api";
import { loginMethods, PASSKEY_CLAIM, type LoginMethod } from "./loginMethods";

export interface LinkingSession {
  subject: string;
  accessToken: string;
  expiresAt: number;
}

function createClient() {
  const domain = import.meta.env.VITE_AUTH0_DOMAIN;
  const clientId = import.meta.env.VITE_AUTH0_CLIENT_ID;
  if (!domain || !clientId) throw new Error("Auth0 sign-in is not configured.");
  // Linking must never replace the app's active account or persisted token cache.
  return new Auth0Client({
    domain, clientId, cacheLocation: "memory",
    authorizeTimeoutInSeconds: 120, httpTimeoutInSeconds: 15,
    authorizationParams: { redirect_uri: window.location.origin, scope: "openid profile email" },
  });
}

export async function prepareAccountLink(subject: string): Promise<LinkingSession> {
  if (!navigator.onLine) throw new Error("Connect to the internet to add a login method.");
  const client = createClient();
  const provider = subject.split("|")[0];
  const primaryConnection = provider === "email" ? "email"
    : provider === "google-oauth2" ? "google-oauth2"
    : provider === "auth0" ? loginMethods[0].connection : undefined;
  if (!primaryConnection) throw new Error("This account's login provider is not supported for linking.");
  const authorizationParams = {
    audience: `https://${import.meta.env.VITE_AUTH0_DOMAIN}/api/v2/`,
    scope: "openid profile email update:current_user_identities",
  };
  await client.loginWithPopup({
    authorizationParams: {
      prompt: "login", max_age: 0,
      connection: primaryConnection,
      ...authorizationParams,
    },
  });
  const claims = await client.getIdTokenClaims();
  if (claims?.sub !== subject) {
    throw new Error("Verify the account you are currently using, not the account you want to add.");
  }
  const accessToken = await client.getTokenSilently({ authorizationParams });
  if (!accessToken) throw new Error("Auth0 did not authorize account linking.");
  return { subject, accessToken, expiresAt: Date.now() + 5 * 60_000 };
}

export async function completeAccountLink(
  session: LinkingSession,
  method: LoginMethod,
  signup = false,
) {
  if (!navigator.onLine) throw new Error("Connect to the internet to add a login method.");
  if (session.expiresAt <= Date.now()) throw new Error("Verification expired. Verify your current account again.");
  const client = createClient();
  const connection = loginMethods.find((entry) => entry.id === method)!.connection;
  await client.loginWithPopup({
    authorizationParams: {
      connection, prompt: "login", max_age: 0,
      ...(signup ? { screen_hint: "signup" } : {}),
    },
  });
  const claims = await client.getIdTokenClaims();
  if (!claims?.__raw || !claims.sub || !claims.email_verified) {
    throw new Error("Verify the new account's email address in Auth0 before linking it.");
  }
  if (method === "passkey" && claims[PASSKEY_CLAIM] !== true) {
    throw new Error("No passkey was used. Create a passkey in Auth0, then choose Use existing passkey to verify it.");
  }
  if (session.expiresAt <= Date.now()) throw new Error("Verification expired. Verify your current account again.");
  if (claims.sub === session.subject) return;

  // Linking an identity with an existing application profile would strand its data.
  try {
    await callApi("/api/me", { token: claims.__raw });
  } catch (error) {
    if (!(error instanceof ApiRequestError && error.status === 404)) throw error;
    const response = await fetch(
      `https://${import.meta.env.VITE_AUTH0_DOMAIN}/api/v2/users/${encodeURIComponent(session.subject)}/identities`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ link_with: claims.__raw }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      console.error("[auth] Account linking failed", { status: response.status });
      throw new Error("Auth0 could not link this account. Verify your current account again and retry.");
    }
    return;
  }
  throw new Error("This login already has an expense account. It was not linked, so neither account's data was changed.");
}
