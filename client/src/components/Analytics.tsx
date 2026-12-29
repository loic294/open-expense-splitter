import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "../utils/analytics";
import { startHeatmaps } from "../utils/heatmaps";

export default function Analytics() {
  const { pathname } = useLocation();
  const previous = useRef<string>();
  useEffect(() => startHeatmaps(), []);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    trackPageView(pathname);
  }, [pathname]);
  return null;
}
