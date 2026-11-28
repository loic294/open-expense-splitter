import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { DEFAULT_THEME, type ThemePreferences } from "../../../server/src/app/utils/themes";
import { useAppData } from "./AppDataContext";
import { useOffline } from "../offline/context";
import { applyTheme, THEME_CACHE_KEY, type ThemeCache } from "../utils/theme";
import { reportError } from "../utils/analytics";

interface ThemePreview {
  profile?: ThemePreferences;
  groupTheme?: string;
}
const ThemeContext = createContext<((preview: ThemePreview | null) => void) | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile, groups, bootstrapping } = useAppData();
  const { user } = useOffline();
  const { pathname } = useLocation();
  const [preview, setPreview] = useState<ThemePreview | null>(null);
  const preferences = useMemo<ThemePreferences>(() => ({
    theme: profile.theme || DEFAULT_THEME.theme,
    custom_theme: profile.custom_theme || "",
    override_group_theme: profile.override_group_theme || 0,
  }), [profile]);
  const groupId = pathname.match(/^\/groups\/([^/]+)(?:\/edit)?\/?$/)?.[1];
  const groupTheme = groups.find((group) => group.id === groupId)?.theme;

  useLayoutEffect(() => {
    try {
      const cached: ThemeCache | null = JSON.parse(localStorage.getItem(THEME_CACHE_KEY) || "null");
      if (cached?.account !== user?.sub) applyTheme(DEFAULT_THEME);
    } catch (error) {
      console.error("[theme] Invalid cached preferences", error);
      reportError(error, { source: "theme" });
      applyTheme(DEFAULT_THEME);
    }
  }, [user?.sub]);

  useLayoutEffect(() => {
    if (bootstrapping || !user?.sub) return;
    applyTheme(preview?.profile || preferences, preview?.groupTheme ?? groupTheme);
    const cache: ThemeCache = {
      account: user.sub, profile: preferences,
      groups: Object.fromEntries(groups.map((group) => [group.id, group.theme || "system"])),
    };
    try {
      localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(cache));
    } catch (error) {
      console.error("[theme] Device preferences could not be cached", error);
      reportError(error, { source: "storage" });
    }
  }, [bootstrapping, user?.sub, preferences, groups, groupTheme, preview]);

  useLayoutEffect(() => () => {
    setPreview(null);
    applyTheme(preferences);
  }, [pathname, preferences]);

  return <ThemeContext.Provider value={setPreview}>{children}</ThemeContext.Provider>;
}

export function useThemePreview() {
  const preview = useContext(ThemeContext);
  if (!preview) throw new Error("Theme settings require ThemeProvider");
  return preview;
}
