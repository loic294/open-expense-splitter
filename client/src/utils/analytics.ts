export function sanitizeAnalyticsPayload(type: string, payload: Record<string, unknown>) {
  if (type !== "event" || payload.name || navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true) ||
    ["localhost", "127.0.0.1", "::1"].includes(location.hostname)) return false;
  const route = (value: string) => {
    const path = new URL(value, location.origin).pathname;
    if (/^\/groups\/new\/?$/.test(path)) return "/groups/new";
    if (/^\/groups\/[^/]+\/edit\/?$/.test(path)) return "/groups/:id/edit";
    if (/^\/groups\/[^/]+\/?$/.test(path)) return "/groups/:id";
    if (/^\/invites\/platform\//.test(path)) return "/invites/platform/:token";
    if (/^\/invites\/group\//.test(path)) return "/invites/group/:token";
    return ["/", "/home", "/profile", "/privacy", "/terms"].includes(path) ? path : "/other";
  };
  let url: string;
  let referrer = "";
  try {
    url = route(String(payload.url || location.pathname));
    if (payload.referrer) {
      const ref = new URL(String(payload.referrer), location.origin);
      referrer = ref.origin === location.origin ? route(ref.href) : ref.origin;
    }
  } catch (error) {
    console.error("[analytics] Invalid pageview URL; event not sent", error);
    return false;
  }
  return {
    website: payload.website, hostname: location.hostname,
    screen: payload.screen, language: payload.language,
    title: "Open Expense Splitter", url, referrer,
  };
}
