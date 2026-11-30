import { useAuth0 } from "@auth0/auth0-react";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import logo from "../assets/OpenExpenseSplitterLogo.svg";
import Footer from "../components/Footer";
import { isInvitePath } from "../utils/authRoutes";

export default function LoginPage() {
  const { loginWithRedirect } = useAuth0();
  const location = useLocation();
  const isInvite = isInvitePath(location.pathname);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (signup = false) => {
    try {
      setError(null);
      await loginWithRedirect(isInvite ? {
        appState: {
          returnTo: `${location.pathname}${location.search}${location.hash}`,
        },
        ...(signup ? { authorizationParams: { screen_hint: "signup" } } : {}),
      } : undefined);
    } catch (error) {
      console.error("[Auth] Failed to start sign-in", error);
      setError("Could not start sign-in. Please try again.");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-base-200">
      <main className="flex flex-1 items-center justify-center px-4 py-10 md:px-6">
        <div className="w-full max-w-md">
          <section className="card card-border bg-base-100 shadow-sm">
            <div className="card-body items-center gap-5 text-center">
              <img
                src={logo}
                alt="Open Expense Splitter logo"
                className="h-14 w-14"
              />
              <div className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {isInvite ? "You have an invitation" : "Open Expense Splitter"}
                </h1>
                <p className="text-sm leading-6 text-base-content/75">
                  {isInvite
                    ? "Log in or create an account to continue. You will return here to review and accept your invite."
                    : "Split shared expenses across trips, events, and households in one place."}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-wide"
                onClick={() => signIn()}
              >
                {isInvite ? "Log in" : "Login with Auth0"}
              </button>
              {isInvite && (
                <button
                  type="button"
                  className="btn btn-outline btn-wide"
                  onClick={() => signIn(true)}
                >
                  Create account
                </button>
              )}
              {error && (
                <div role="alert" className="alert alert-error">
                  <span>{error}</span>
                </div>
              )}
            </div>
          </section>
          <div className="mt-4">
            <Footer center />
          </div>
        </div>
      </main>
    </div>
  );
}
