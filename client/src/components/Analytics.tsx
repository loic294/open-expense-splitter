import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "../utils/analytics";

export default function Analytics() {
  const { pathname } = useLocation();
  const previous = useRef<string>();
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    trackPageView(pathname);
  }, [pathname]);
  return null;
}
