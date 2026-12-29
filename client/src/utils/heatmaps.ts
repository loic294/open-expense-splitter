import { analyticsDisabled, pageRoute } from "./analytics";

interface HeatmapEvent {
  type: "click" | "scroll";
  url: string;
  timestamp: number;
  viewportW: number;
  viewportH: number;
  pageW: number;
  pageH: number;
  x?: number;
  y?: number;
  pageX?: number;
  pageY?: number;
  scrollPct?: number;
}

// The upstream recorder can upload DOM snapshots and bypasses before-send.
// Use only its heatmap protocol, never its session-replay implementation.
export function startHeatmaps() {
  if (analyticsDisabled()) return;
  const script = document.querySelector<HTMLScriptElement>("script[data-website-id][data-before-send]");
  const website = script?.dataset.websiteId;
  if (!script || !website) return;
  const host = new URL(script.src).origin;
  const controller = new AbortController();
  let stopped = false;
  let enabled = false;
  let events: HeatmapEvent[] = [];
  let scrollPath = "";
  let scrollDepth = 0;

  function allowed() {
    if (analyticsDisabled()) return false;
    try {
      return !localStorage.getItem("umami.disabled");
    } catch (error) {
      console.warn("[analytics] Heatmap privacy preference unavailable; tracking disabled", error);
      return false;
    }
  }

  async function flush() {
    const batch = events;
    events = [];
    if (!batch.length || !allowed()) return;
    const session = window.umami?.getSession?.();
    if (!session?.cache || session.website !== website) {
      console.info("[analytics] Heatmap session unavailable; telemetry discarded");
      return;
    }
    try {
      const response = await fetch(`${host}/api/record`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-umami-cache": session.cache },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
        body: JSON.stringify({
          type: "heatmap",
          payload: { website, events: batch, timestamp: Math.floor(Date.now() / 1000) },
        }),
      });
      if (!response.ok) console.warn("[analytics] Heatmap delivery failed", response.status);
    } catch (error) {
      console.warn("[analytics] Heatmap delivery failed", error);
    }
  }

  function metrics() {
    const root = document.scrollingElement || document.documentElement;
    return {
      url: pageRoute(location.pathname), timestamp: Date.now(),
      viewportW: window.innerWidth, viewportH: window.innerHeight,
      pageW: Math.max(root.scrollWidth, window.innerWidth),
      pageH: Math.max(root.scrollHeight, window.innerHeight),
    };
  }

  function enqueue(event: HeatmapEvent) {
    if (!enabled || !allowed()) return;
    events.push(event);
    if (events.length >= 20) void flush();
  }

  function click(event: MouseEvent) {
    if (!event.isTrusted || event.button !== 0) return;
    enqueue({
      ...metrics(), type: "click",
      x: Math.round(event.clientX), y: Math.round(event.clientY),
      pageX: Math.round(event.pageX), pageY: Math.round(event.pageY),
    });
  }

  function scroll() {
    const data = metrics();
    if (scrollPath !== location.pathname) {
      scrollPath = location.pathname;
      scrollDepth = 0;
    }
    const pct = Math.max(0, Math.min(100, Math.round((window.scrollY + data.viewportH) / data.pageH * 100)));
    if (pct <= scrollDepth) return;
    scrollDepth = pct;
    enqueue({ ...data, type: "scroll", scrollPct: pct });
  }

  async function configure() {
    if (!allowed()) return;
    try {
      const response = await fetch(`${host}/api/websites/${website}/recorder`, {
        credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal,
      });
      if (!response.ok) {
        console.warn("[analytics] Heatmap configuration failed", response.status);
        return;
      }
      const config: unknown = await response.json();
      if (stopped || !allowed() || !config || typeof config !== "object") return;
      if (!("enabled" in config) || config.enabled !== true ||
          !("heatmapEnabled" in config) || config.heatmapEnabled !== true ||
          !("heatmapSampleRate" in config) || typeof config.heatmapSampleRate !== "number" ||
          !Number.isFinite(config.heatmapSampleRate) || config.heatmapSampleRate <= 0 ||
          config.heatmapSampleRate > 1 || Math.random() >= config.heatmapSampleRate) return;
      enabled = true;
      document.addEventListener("click", click, { capture: true, passive: true });
      window.addEventListener("scroll", scroll, { passive: true });
      scroll();
    } catch (error) {
      if (!controller.signal.aborted) console.warn("[analytics] Heatmap configuration failed", error);
    }
  }

  function visibility() {
    if (document.visibilityState === "hidden") void flush();
  }

  void configure();
  const timer = window.setInterval(() => { void flush(); }, 5000);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", flush);
  return () => {
    stopped = true;
    controller.abort();
    window.clearInterval(timer);
    document.removeEventListener("click", click, true);
    window.removeEventListener("scroll", scroll);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", flush);
    void flush();
  };
}
