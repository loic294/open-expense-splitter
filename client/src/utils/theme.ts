import { DEFAULT_THEME, isThemeName, parseCustomTheme, type ThemePreferences } from "../../../server/src/app/utils/themes";
import { reportError } from "./analytics";

export const THEME_CACHE_KEY = "expense-splitter:theme";
export interface ThemeCache {
  account: string;
  profile: ThemePreferences;
  groups: Record<string, string>;
}

export function applyTheme(profile: ThemePreferences, groupTheme?: string) {
  const requested = !profile.override_group_theme && groupTheme && groupTheme !== "system"
    ? groupTheme : profile.theme;
  const theme = isThemeName(requested) ? requested : "system";
  document.getElementById("custom-theme")?.remove();
  if (theme === "system") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.dataset.theme = theme;
  }
  if (theme === "custom") {
    const variables = parseCustomTheme(profile.custom_theme);
    const style = document.createElement("style");
    style.id = "custom-theme";
    style.textContent = `[data-theme="custom"]{${Object.entries(variables).map(([key, value]) => `${key}:${value}`).join(";")}}`;
    document.head.append(style);
  }
}

export function restoreTheme() {
  try {
    const session = JSON.parse(localStorage.getItem("expense-splitter:offline-session") || "null");
    const cache: ThemeCache | null = JSON.parse(localStorage.getItem(THEME_CACHE_KEY) || "null");
    if (!cache || cache.account !== session?.sub) return;
    const groupId = location.pathname.match(/^\/groups\/([^/]+)(?:\/edit)?\/?$/)?.[1];
    applyTheme({ ...DEFAULT_THEME, ...cache.profile }, groupId && cache.groups[groupId]);
  } catch (error) {
    console.error("[theme] Could not restore saved theme", error);
    reportError(error, { source: "theme" });
    document.documentElement.removeAttribute("data-theme");
    document.getElementById("custom-theme")?.remove();
  }
}

export function clearThemeCache() {
  localStorage.removeItem(THEME_CACHE_KEY);
  applyTheme(DEFAULT_THEME);
}
