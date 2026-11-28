import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState } from "react";
import { useOffline } from "./offline/context";
import { SyncError } from "./offline/engine";

// API calls use explicit backend URLs when configured.
// In production, default to same-origin so Cloudflare Pages Functions can proxy /api/*.
export const API_URL =
  import.meta.env.VITE_PUBLIC_BACKEND_URL ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? "" : "http://localhost:3000");

function createRequestId() {
  return `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface ApiError {
  error: string;
  current?: import("./offline/store").Row | null;
}

export class ApiRequestError extends SyncError {
  constructor(
    message: string,
    status: number,
    current?: import("./offline/store").Row | null,
  ) {
    super(message, status, current);
    this.name = "ApiRequestError";
  }
}

export function isAuthenticationFailure(error: unknown) {
  return error instanceof ApiRequestError && error.status === 401;
}

export async function callApi(
  endpoint: string,
  options: RequestInit & { token?: string } = {},
) {
  const { token, ...fetchOptions } = options;
  const method = fetchOptions.method ?? "GET";
  const requestId = createRequestId();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Request-ID": requestId,
  };

  if (fetchOptions.headers) {
    new Headers(fetchOptions.headers).forEach((value, key) => {
      headers[key] = value;
    });
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  console.debug("[api] request", {
    requestId,
    method,
    url: `${API_URL}${endpoint}`,
    hasToken: !!token,
    body: typeof fetchOptions.body === "string" ? fetchOptions.body : undefined,
  });

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...fetchOptions,
    headers,
  });

  if (!response.ok) {
    const error = (await response
      .json()
      .catch(() => ({ error: "API error" }))) as ApiError;
    console.error("[api] response error", {
      requestId,
      method,
      endpoint,
      status: response.status,
      responseRequestId: response.headers.get("X-Request-ID"),
      error,
    });
    throw new ApiRequestError(error.error || "API error", response.status, error.current);
  }

  console.debug("[api] response ok", {
    requestId,
    method,
    endpoint,
    status: response.status,
    responseRequestId: response.headers.get("X-Request-ID"),
  });
  return response.json();
}

export function useApiCall() {
  return useOffline().apiCall;
}

export function useUserProfile() {
  const { user, isAuthenticated } = useAuth0();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const apiCall = useApiCall();

  useEffect(() => {
    if (!isAuthenticated) {
      setProfile(null);
      return;
    }

    const fetchProfile = async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await apiCall("/api/me");
        setProfile(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to fetch profile",
        );
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [isAuthenticated, user, apiCall]);

  return { profile, loading, error };
}
