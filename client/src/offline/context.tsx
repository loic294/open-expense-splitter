import { useAuth0, type User } from "@auth0/auth0-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { API_URL, ApiRequestError, callApi, isAuthenticationFailure } from "../api";
import { OfflineClient, OFFLINE_CHANGED } from "./engine";
import { readLocalData, type LocalData } from "./store";
import { useRegisterSW } from "virtual:pwa-register/react";
import { clearThemeCache } from "../utils/theme";
import { reportError } from "../utils/analytics";

const SESSION_KEY = "expense-splitter:offline-session";
export interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
interface OfflineContextValue {
  user?: User;
  online: boolean;
  authenticated: boolean;
  client?: OfflineClient;
  data?: LocalData;
  error?: string;
  apiCall: OfflineClient["request"];
  clearSession: () => void;
  clearError: () => void;
  install?: InstallEvent;
  clearInstall: () => void;
  offlineReady: boolean;
  needRefresh: boolean;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
}
const OfflineContext = createContext<OfflineContextValue | null>(null);

function savedUser(): User | undefined {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error("[offline] Invalid saved session", error);
    reportError(error, { source: "storage" });
    return undefined;
  }
}

export function OfflineProvider({ children }: { children: ReactNode }) {
  const auth = useAuth0();
  const [online, setOnline] = useState(navigator.onLine);
  const [remembered, setRemembered] = useState(savedUser);
  const [data, setData] = useState<LocalData>();
  const [error, setError] = useState<string>();
  const [install, setInstall] = useState<InstallEvent>();
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: (error) => {
      console.error("[pwa] Service worker registration failed", error);
      reportError(error, { source: "pwa" });
      setError("Offline app files could not be installed. Reload online to retry.");
    },
  });
  const user = auth.isAuthenticated ? auth.user : !online ? remembered : undefined;
  const account = user?.sub ? `${API_URL}|${user.sub}` : undefined;
  const transport = useCallback(async (endpoint: string, options: RequestInit = {}) => {
    if (!auth.isAuthenticated) throw new ApiRequestError("Sign in again to sync. Your local changes are still saved.", 401);
    const acquire = async (force = false) => {
      try {
        await auth.getAccessTokenSilently({ cacheMode: force ? "off" : "on", timeoutInSeconds: 15 });
      } catch (error) {
        console.error("[auth] Session renewal failed", error);
        reportError(error, { source: "auth" });
        if (error && typeof error === "object" && "error" in error &&
          ["login_required", "interaction_required", "consent_required", "missing_refresh_token", "invalid_grant"].includes(String(error.error))) {
          throw new ApiRequestError("Sign in again to sync. Your local changes are still saved.", 401);
        }
        throw error;
      }
      const claims = await auth.getIdTokenClaims();
      if (!claims?.__raw) throw new ApiRequestError("Sign in again to sync. Your local changes are still saved.", 401);
      if (claims.sub !== auth.user?.sub) throw new ApiRequestError("Account changed. Sign in to the original account to sync its local changes.", 401);
      return claims;
    };
    let claims = await acquire();
    let refreshed = false;
    // Access tokens and ID tokens have separate lifetimes and cache entries.
    if (!claims.exp || claims.exp <= Date.now() / 1000 + 30) {
      claims = await acquire(true);
      refreshed = true;
    }
    if (!claims.exp || claims.exp <= Date.now() / 1000) {
      throw new ApiRequestError("Sign in again to sync. Your local changes are still saved.", 401);
    }
    console.debug("[auth] API token acquisition", { tokenSource: "id-token", hasToken: true });
    try {
      return await callApi(endpoint, { ...options, token: claims.__raw });
    } catch (error) {
      if (isAuthenticationFailure(error)) {
        if (!refreshed && navigator.onLine) {
          const renewed = await acquire(true);
          try {
            return await callApi(endpoint, { ...options, token: renewed.__raw });
          } catch (retryError) {
            if (!isAuthenticationFailure(retryError)) throw retryError;
          }
        }
        throw new ApiRequestError("Sign in again to sync. Your local changes are still saved.", 401);
      }
      throw error;
    }
  }, [auth.isAuthenticated, auth.user?.sub, auth.getAccessTokenSilently, auth.getIdTokenClaims]);
  const client = useMemo(() => account ? new OfflineClient(account, transport) : undefined, [account, transport]);

  useEffect(() => {
    if (!auth.isAuthenticated || !auth.user?.sub) return;
    const session = { sub: auth.user.sub, name: auth.user.name, email: auth.user.email, picture: auth.user.picture };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      setRemembered(session);
    } catch (error) {
      console.error("[offline] Session persistence failed", error);
      reportError(error, { source: "storage" });
      setError("Offline sign-in could not be saved on this device.");
    }
  }, [auth.isAuthenticated, auth.user?.sub, auth.user?.name, auth.user?.email, auth.user?.picture]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallEvent);
    };
    const installed = () => setInstall(undefined);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    const read = async () => {
      if (!client) return;
      try {
        const next = await readLocalData(client.account);
        if (!cancelled) setData(next);
      } catch (error) {
        console.error("[offline] Local data unavailable", error);
        reportError(error, { source: "storage" });
        if (!cancelled) setError(error instanceof Error ? error.message : "Local storage unavailable");
      }
    };
    void read();
    window.addEventListener(OFFLINE_CHANGED, read);
    const timer = window.setInterval(read, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener(OFFLINE_CHANGED, read);
    };
  }, [client]);

  useEffect(() => {
    if (!client || !online || !auth.isAuthenticated) return;
    let cancelled = false;
    const sync = async () => {
      if (!navigator.onLine) return;
      try {
        await client.sync();
        const next = await readLocalData(client.account);
        if (!cancelled && !next.queue.length) setError(undefined);
      } catch (error) {
        console.error("[offline] Background sync failed", error);
        reportError(error, { source: "sync" });
        if (!cancelled) setError(error instanceof Error ? error.message : "Sync failed");
      }
    };
    void sync();
    const timer = window.setInterval(sync, 15000);
    window.addEventListener("focus", sync);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", sync);
    };
  }, [client, online, auth.isAuthenticated]);

  const apiCall = useCallback(async (endpoint: string, options: RequestInit = {}) => {
    if (endpoint === "/api/auth/login" && client) {
      if (!navigator.onLine) {
        const local = await readLocalData(client.account);
        if (!local.snapshot.resources.profile) throw new Error("Sign in online once before using this device offline.");
        return { userId: local.snapshot.resources.profile.id };
      }
      try {
        const result = await transport(endpoint, options);
        await client.refresh();
        await client.resumeAfterSignIn();
        setError(undefined);
        return result;
      } catch (error) {
        console.error("[offline] Initialization failed", error);
        reportError(error, { source: "auth", endpoint });
        setError(error instanceof Error ? error.message : "Unable to connect. Local changes are still saved.");
        if ((error instanceof TypeError || error instanceof ApiRequestError) &&
          (await readLocalData(client.account)).snapshot.resources.profile) {
          return { offline: true };
        }
        throw error;
      }
    }
    try {
      return await (client ? client.request(endpoint, options) : transport(endpoint, options));
    } catch (error) {
      console.error("[offline] Request failed", { endpoint, error });
      reportError(error, { source: "api", endpoint, method: options.method || "GET" });
      setError(error instanceof Error ? error.message : "Request failed");
      throw error;
    }
  }, [client, transport]);
  const clearSession = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    clearThemeCache();
    setRemembered(undefined);
    setData(undefined);
  }, []);
  const clearInstall = useCallback(() => setInstall(undefined), []);
  const clearError = useCallback(() => setError(undefined), []);
  const value = useMemo(() => ({
    user, online, authenticated: !!user?.sub, client, data, error, apiCall, clearSession, clearError,
    install, clearInstall, offlineReady: offlineReady || !!navigator.serviceWorker?.controller, needRefresh, updateServiceWorker,
  }), [user, online, client, data, error, apiCall, clearSession, clearError, install, clearInstall, offlineReady, needRefresh, updateServiceWorker]);
  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline() {
  const value = useContext(OfflineContext);
  if (!value) throw new Error("useOffline must be used within OfflineProvider");
  return value;
}
