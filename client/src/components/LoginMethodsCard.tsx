import { useAuth0 } from "@auth0/auth0-react";
import { useState } from "react";
import { useOffline } from "../offline/context";
import { completeAccountLink, prepareAccountLink, type LinkingSession } from "../utils/accountLinking";
import type { LoginMethod } from "../utils/loginMethods";

export default function LoginMethodsCard() {
  const { user } = useAuth0();
  const { online } = useOffline();
  const [method, setMethod] = useState<LoginMethod>();
  const [session, setSession] = useState<LinkingSession>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();

  const verify = async (nextMethod: LoginMethod) => {
    if (!user?.sub) return;
    setBusy(true);
    setSession(undefined);
    setError(undefined);
    setMessage(undefined);
    setMethod(nextMethod);
    try {
      setSession(await prepareAccountLink(user.sub));
    } catch (error) {
      console.error("[auth] Current account verification failed", error);
      setError(error instanceof Error ? error.message : "Could not verify your account.");
    } finally {
      setBusy(false);
    }
  };
  const link = async (signup = false) => {
    if (!session || !method || session.subject !== user?.sub) return;
    setBusy(true);
    setError(undefined);
    try {
      await completeAccountLink(session, method, signup);
      setSession(undefined);
      setMessage("Login method added. Your existing account and expenses are unchanged.");
    } catch (error) {
      console.error("[auth] Adding login method failed", error);
      setError(error instanceof Error ? error.message : "Could not add this login method.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card card-border rounded-md bg-base-100" aria-labelledby="login-methods-heading">
      <div className="card-body gap-3 p-3 md:p-4">
        <h2 id="login-methods-heading" className="card-title text-base">Login methods</h2>
        <p className="text-sm text-base-content/70">
          Add Gmail, an email one-time code, or a passkey to this account.
          First verify your current account, then authenticate the method you want to add.
          Existing separate expense accounts cannot be merged here.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button className="btn btn-sm" disabled={busy || !online || !user?.sub} onClick={() => verify("google")}>Add Gmail account</button>
          <button className="btn btn-sm" disabled={busy || !online || !user?.sub} onClick={() => verify("email")}>Add one-time code</button>
          <button className="btn btn-sm" disabled={busy || !online || !user?.sub} onClick={() => verify("passkey")}>Add passkey</button>
        </div>
        {session && session.subject === user?.sub && (
          <div className="flex flex-col items-start gap-2 rounded-box border border-base-300 p-3">
            <p className="text-sm">Current account verified. Continue in Auth0 to add your new login method.</p>
            <button className="btn btn-sm btn-primary" disabled={busy || !online} onClick={() => link(method === "passkey")}>
              {method === "passkey" ? "Create passkey" : method === "google" ? "Continue with Gmail" : "Continue with one-time code"}
            </button>
            {method === "passkey" && (
              <button className="btn btn-sm btn-ghost" disabled={busy || !online} onClick={() => link()}>Use existing passkey</button>
            )}
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setSession(undefined)}>Cancel</button>
          </div>
        )}
        {!online && <p className="text-sm">Connect to the internet to manage login methods.</p>}
        {busy && <p role="status" className="text-sm">Complete verification in the Auth0 window.</p>}
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        {message && <p role="status" className="text-sm text-success">{message}</p>}
      </div>
    </section>
  );
}
