import { restoreTheme } from "./utils/theme";
import { sanitizeAnalyticsPayload } from "./utils/analytics";

declare global {
  interface Window {
    expenseSplitterBeforeSend: typeof sanitizeAnalyticsPayload;
  }
}
restoreTheme();
window.expenseSplitterBeforeSend = sanitizeAnalyticsPayload;
