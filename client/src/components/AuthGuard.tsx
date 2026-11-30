import { useAuth0 } from "@auth0/auth0-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import HomePage from "../pages/HomePage";
import LoginPage from "../pages/LoginPage";
import { isInvitePath, isUnauthenticatedPath } from "../utils/authRoutes";
import { useOffline } from "../offline/context";

export default function AuthGuard() {
  const { isLoading } = useAuth0();
  const { authenticated: isAuthenticated, online } = useOffline();
  const location = useLocation();
  const loginVariant = import.meta.env.VITE_LOGIN_VARIANT;
  const shouldUseHomePage = loginVariant === "home";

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
    if (!isUnauthenticatedPath(location.pathname)) {
      return <Navigate to="/" replace />;
    }

    return shouldUseHomePage && !isInvitePath(location.pathname)
      ? <HomePage />
      : <LoginPage />;
  }

  return <Outlet />;
}
