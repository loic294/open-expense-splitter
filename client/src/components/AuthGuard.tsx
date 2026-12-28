import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import HomePage from "../pages/HomePage";
import LoginPage from "../pages/LoginPage";
import { isInvitePath, isUnauthenticatedPath } from "../utils/authRoutes";
import { useOffline } from "../offline/context";

export default function AuthGuard() {
  const { isLoading, error } = useAuth0();
  const { authenticated: isAuthenticated, online } = useOffline();
  const location = useLocation();
  const loginVariant = import.meta.env.VITE_LOGIN_VARIANT;
  const shouldUseHomePage = loginVariant === "home";
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!isLoading || !online) {
      setTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      console.error("[auth] Session initialization timed out");
      setTimedOut(true);
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [isLoading, online]);

  if (online && (error || timedOut)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-base-200 p-4">
        <section className="card card-border max-w-md bg-base-100">
          <div className="card-body">
            <h1 className="card-title">Your session could not be restored</h1>
            <p>Your local changes are still saved. Sign in again to continue online.</p>
            <Link className="btn btn-primary" to="/login">Sign in again</Link>
            <button className="btn btn-ghost" onClick={() => window.location.reload()}>Retry</button>
          </div>
        </section>
      </main>
    );
  }

  if (isLoading && (online || !isAuthenticated)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base-200">
        <span
          className="loading loading-spinner loading-lg"
          aria-hidden="true"
        />
        <span className="sr-only" role="status">
          Loading…
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (isInvitePath(location.pathname)) return <LoginPage />;
    if (shouldUseHomePage) {
      return isUnauthenticatedPath(location.pathname) ? <HomePage /> : <Navigate to="/" replace />;
    }
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={returnTo === "/" ? "/login" : `/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }

  return <Outlet />;
}
