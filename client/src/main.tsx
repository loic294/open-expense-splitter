import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { Auth0ProviderWrapper } from "./Auth0Provider.tsx";
import "./index.css";
import { OfflineProvider } from "./offline/context";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Auth0ProviderWrapper>
      <OfflineProvider>
        <App />
      </OfflineProvider>
    </Auth0ProviderWrapper>
  </React.StrictMode>,
);
