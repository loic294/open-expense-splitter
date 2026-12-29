const EVENT_NAMES = [
  "expense_created", "expense_updated", "expense_deleted", "expenses_imported",
  "import_started", "import_failed", "import_mapping_saved",
  "group_created", "group_updated", "group_theme_changed",
  "profile_updated", "currency_changed", "columns_changed",
  "contact_invited", "contact_invite_accepted", "group_invited", "group_invite_accepted",
  "emoji_saved", "emoji_deleted",
  "telemetry_check",
] as const;
type AnalyticsEvent = typeof EVENT_NAMES[number];
type ErrorSource = "runtime" | "api" | "sync" | "storage" | "auth" | "csv" | "render" | "pwa" | "theme" | "diagnostic";
interface ErrorContext {
  source: ErrorSource;
  endpoint?: string;
  method?: string;
  status?: number;
  requestId?: string;
}
interface UmamiTracker {
  track: (event: string | ((payload: Record<string, unknown>) => Record<string, unknown>), data?: Record<string, unknown>) => Promise<void>;
  getSession?: () => { cache?: string; website?: string };
  captureException?: (error: unknown, options: { tags: Record<string, string> }) => Promise<void>;
}
declare global {
  interface Window {
    umami?: UmamiTracker;
  }
}

const OPERATIONS: { pattern: RegExp; route: string; events: Partial<Record<string, AnalyticsEvent>> }[] = [
  { pattern: /^\/api\/spendings\/import$/, route: "/api/spendings/import", events: { POST: "expenses_imported" } },
  { pattern: /^\/api\/spendings\/import-mapping$/, route: "/api/spendings/import-mapping", events: { PUT: "import_mapping_saved" } },
  { pattern: /^\/api\/spendings$/, route: "/api/spendings", events: { POST: "expense_created" } },
  { pattern: /^\/api\/spendings\/[^/]+$/, route: "/api/spendings/:id", events: { PATCH: "expense_updated", DELETE: "expense_deleted" } },
  { pattern: /^\/api\/groups$/, route: "/api/groups", events: { POST: "group_created" } },
  { pattern: /^\/api\/groups\/[^/]+$/, route: "/api/groups/:id", events: { PATCH: "group_updated" } },
  { pattern: /^\/api\/groups\/[^/]+\/theme$/, route: "/api/groups/:id/theme", events: { PUT: "group_theme_changed" } },
  { pattern: /^\/api\/(?:groups|batches)\/[^/]+\/currency-preference$/, route: "/api/groups/:id/currency-preference", events: { PUT: "currency_changed" } },
  { pattern: /^\/api\/(?:groups|batches)\/[^/]+\/column-visibility$/, route: "/api/groups/:id/column-visibility", events: { PUT: "columns_changed" } },
  { pattern: /^\/api\/me$/, route: "/api/me", events: { PATCH: "profile_updated" } },
  { pattern: /^\/api\/contacts\/invites$/, route: "/api/contacts/invites", events: { POST: "contact_invited" } },
  { pattern: /^\/api\/platform-invites\/[^/]+\/accept$/, route: "/api/platform-invites/:token/accept", events: { POST: "contact_invite_accepted" } },
  { pattern: /^\/api\/group-invites\/[^/]+\/accept$/, route: "/api/group-invites/:token/accept", events: { POST: "group_invite_accepted" } },
  { pattern: /^\/api\/groups\/[^/]+\/member-invites$/, route: "/api/groups/:id/member-invites", events: { POST: "group_invited" } },
  { pattern: /^\/api\/batches\/[^/]+\/emojis$/, route: "/api/batches/:id/emojis", events: { POST: "emoji_saved" } },
  { pattern: /^\/api\/batches\/[^/]+\/emojis\/(?:category|tag)\/.+$/, route: "/api/batches/:id/emojis/:type/:name", events: { DELETE: "emoji_deleted" } },
  { pattern: /^\/api\/(?:auth\/login|offline\/sync|offline\/snapshot|contacts|exchange-rates\/resolve)$/, route: "", events: {} },
];

export function analyticsDisabled() {
  return typeof window === "undefined" || typeof navigator === "undefined" ||
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true) ||
    !["app.openexpensesplitter.com", "open-expense-splitter.loicba.me", "open-expense-splitter.pages.dev"].includes(location.hostname);
}

export function pageRoute(value: string) {
  const path = new URL(value, location.origin).pathname;
  if (/^\/groups\/new\/?$/.test(path)) return "/groups/new";
  if (/^\/groups\/[^/]+\/edit\/?$/.test(path)) return "/groups/:id/edit";
  if (/^\/groups\/[^/]+\/?$/.test(path)) return "/groups/:id";
  if (/^\/invites\/platform\//.test(path)) return "/invites/platform/:token";
  if (/^\/invites\/group\//.test(path)) return "/invites/group/:token";
  return ["/", "/home", "/login", "/profile", "/about", "/privacy", "/terms"].includes(path) ? path : "/other";
}

function apiRoute(value: string) {
  const path = new URL(value, location.origin).pathname;
  const operation = OPERATIONS.find((item) => item.pattern.test(path));
  return operation ? operation.route || path : "/api/other";
}

function errorTags(context: Record<string, unknown>) {
  const tags: Record<string, string> = {};
  const sources: ErrorSource[] = ["runtime", "api", "sync", "storage", "auth", "csv", "render", "pwa", "theme", "diagnostic"];
  tags.source = sources.some((source) => source === context.source) ? String(context.source) : "runtime";
  if (typeof context.endpoint === "string") tags.endpoint = apiRoute(context.endpoint);
  if (typeof context.method === "string" && /^(GET|POST|PUT|PATCH|DELETE)$/.test(context.method)) tags.method = context.method;
  const status = Number(context.status);
  if (Number.isInteger(status) && status >= 100 && status <= 599) tags.status = String(status);
  if (typeof context.requestId === "string" && /^web_\d{13}_[a-z0-9]{1,8}$/.test(context.requestId)) tags.requestId = context.requestId;
  return tags;
}

function safeStack(value: unknown) {
  if (typeof value !== "string") return "";
  return value.split("\n").slice(0, 50).flatMap((line) => {
    const match = line.match(/(https?:\/\/[^\s()]+):(\d+):(\d+)\)?$/);
    if (!match) return [];
    const url = new URL(match[1]);
    return url.origin === location.origin && /^\/assets\/[\w.-]+\.js$/.test(url.pathname)
      ? [`at ${url.origin}${url.pathname}:${match[2]}:${match[3]}`] : [];
  }).join("\n");
}

export function sanitizeAnalyticsPayload(type: string, payload: Record<string, unknown>) {
  if (analyticsDisabled() || !["event", "error"].includes(type)) return false;
  if (type === "event" && payload.name &&
    !EVENT_NAMES.some((name) => name === payload.name)) return false;
  let url: string;
  let referrer = "";
  try {
    url = pageRoute(type === "error" || payload.name ? location.pathname : String(payload.url || location.pathname));
    if (payload.referrer) {
      const ref = new URL(String(payload.referrer), location.origin);
      referrer = ref.origin === location.origin ? pageRoute(ref.href) : ref.origin;
    }
    if (type === "error") {
      const tags = errorTags(payload.tags && typeof payload.tags === "object" ? payload.tags as Record<string, unknown> : {});
      const name = ["Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "ApiRequestError", "SyncError"].includes(String(payload.name)) ? String(payload.name) : "Error";
      return {
        version: 1, website: payload.website, eventId: payload.eventId, timestamp: payload.timestamp,
        name, message: tags.source === "diagnostic" ? "Telemetry verification (not an application failure)" : `${name}: ${tags.source} failure`,
        stack: safeStack(payload.stack),
        url, screen: payload.screen, language: payload.language,
        handled: payload.handled === true, tags,
        environment: "production",
        release: typeof payload.release === "string" && /^(?:[a-f0-9]{7,40}|unversioned)$/.test(payload.release) ? payload.release : "unversioned",
      };
    }
  } catch (error) {
    console.error("[analytics] Invalid telemetry payload; not sent", error);
    return false;
  }
  const data = payload.data && typeof payload.data === "object" ? payload.data as Record<string, unknown> : {};
  const count = typeof data.count === "number" && Number.isSafeInteger(data.count) && data.count >= 0 ? data.count : undefined;
  return {
    website: payload.website, hostname: location.hostname,
    screen: payload.screen, language: payload.language,
    title: "Open Expense Splitter", url, referrer,
    ...(payload.name ? { name: payload.name, data: count === undefined ? {} : { count } } : {}),
  };
}

const pending: ((tracker: UmamiTracker) => Promise<void> | undefined)[] = [];
const reportedErrors = new WeakSet<object>();
let waiting = false;
let previousPage: string | undefined;

function send(action: (tracker: UmamiTracker) => Promise<void> | undefined) {
  if (analyticsDisabled()) return;
  if (window.umami) {
    try {
      action(window.umami)?.catch((error) => console.warn("[analytics] Delivery failed", error));
    } catch (error) {
      console.warn("[analytics] Tracker call failed", error);
    }
  } else if (document.readyState === "loading" && pending.length < 40) {
    pending.push(action);
    if (!waiting) {
      waiting = true;
      document.addEventListener("DOMContentLoaded", () => {
        waiting = false;
        const actions = pending.splice(0);
        if (!analyticsDisabled() && !window.umami) {
          console.info("[analytics] Tracker unavailable; queued telemetry discarded");
          return;
        }
        actions.forEach(send);
      }, { once: true });
    }
  } else {
    console.info("[analytics] Tracker unavailable; telemetry not sent");
  }
}

export function trackPageView(pathname: string) {
  if (analyticsDisabled()) {
    previousPage = undefined;
    return;
  }
  const referrer = previousPage;
  previousPage = pathname;
  send((tracker) => tracker.track((payload) => ({
    ...payload, url: pathname, ...(referrer === undefined ? {} : { referrer }),
  })));
}

export function trackEvent(name: AnalyticsEvent, count?: number) {
  send((tracker) => tracker.track(name, count === undefined ? {} : { count }));
}

export function trackMutation(endpoint: string, method: string, result?: unknown) {
  if (analyticsDisabled()) return;
  const path = new URL(endpoint, location.origin).pathname;
  const name = OPERATIONS.find((item) => item.pattern.test(path))?.events[method.toUpperCase()];
  if (!name) return;
  const imported = result && typeof result === "object" && "imported" in result ? result.imported : undefined;
  trackEvent(name, name === "expenses_imported" ? (Array.isArray(imported) ? imported.length : undefined) : 1);
}

export function reportError(error: unknown, context: ErrorContext) {
  if (analyticsDisabled()) return;
  if (error && typeof error === "object") {
    if (reportedErrors.has(error)) return;
    reportedErrors.add(error);
  }
  const status = error && typeof error === "object" && "status" in error ? error.status : context.status;
  send((tracker) => {
    if (!tracker.captureException) {
      console.warn("[analytics] This tracker does not support error reporting");
      return;
    }
    return tracker.captureException(error, { tags: errorTags({ ...context, status }) });
  });
}
