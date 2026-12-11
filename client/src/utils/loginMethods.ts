export const loginMethods = [
  { id: "passkey", label: "Login with passkey", connection: import.meta.env.VITE_AUTH0_PASSKEY_CONNECTION || "Username-Password-Authentication" },
  { id: "email", label: "Login with one-time password", connection: "email" },
  { id: "google", label: "Login with Gmail", connection: "google-oauth2" },
] as const;

export type LoginMethod = typeof loginMethods[number]["id"];

export const PASSKEY_CLAIM = "https://open-expense-splitter.loicba.me/passkey-authenticated";
