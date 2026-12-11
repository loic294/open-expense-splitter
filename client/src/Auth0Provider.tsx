import React from "react";
import { Auth0Provider, type AppState } from "@auth0/auth0-react";

interface Auth0ProviderWrapperProps {
  children: React.ReactNode;
}

function onRedirectCallback(appState?: AppState) {
  const returnTo = appState?.returnTo;
  const destination = new URL(
    typeof returnTo === "string" && returnTo.startsWith("/") ? returnTo : "/",
    window.location.origin,
  );
  window.location.replace(
    destination.origin === window.location.origin
      ? `${destination.pathname}${destination.search}${destination.hash}`
      : "/",
  );
}

export const Auth0ProviderWrapper: React.FC<Auth0ProviderWrapperProps> = ({
  children,
}) => {
  const domain = import.meta.env.VITE_AUTH0_DOMAIN;
  const clientId = import.meta.env.VITE_AUTH0_CLIENT_ID;

  if (!domain || !clientId) {
    console.error(
      "Auth0 configuration missing. Please set VITE_AUTH0_DOMAIN and VITE_AUTH0_CLIENT_ID",
    );
    return <>{children}</>;
  }

  const redirectUri = window.location.origin;

  return (
    <Auth0Provider
      domain={domain}
      clientId={clientId}
      cacheLocation="localstorage"
      useRefreshTokens
      useRefreshTokensFallback
      authorizeTimeoutInSeconds={15}
      httpTimeoutInSeconds={15}
      sessionCheckExpiryDays={30}
      onRedirectCallback={onRedirectCallback}
      authorizationParams={{
        redirect_uri: redirectUri,
        scope: "openid profile email",
      }}
    >
      {children}
    </Auth0Provider>
  );
};
