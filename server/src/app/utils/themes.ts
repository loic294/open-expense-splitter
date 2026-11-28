export const BUILTIN_THEMES = [
  "light", "dark", "cupcake", "bumblebee", "emerald", "corporate",
  "synthwave", "retro", "cyberpunk", "valentine", "halloween", "garden",
  "forest", "aqua", "lofi", "pastel", "fantasy", "wireframe", "black",
  "luxury", "dracula", "cmyk", "autumn", "business", "acid", "lemonade",
  "night", "coffee", "winter", "dim", "nord", "sunset", "caramellatte",
  "abyss", "silk",
] as const;

export const THEME_NAMES = ["system", ...BUILTIN_THEMES, "custom"] as const;
export type ThemeName = typeof THEME_NAMES[number];
export interface ThemePreferences {
  theme: ThemeName;
  custom_theme: string;
  override_group_theme: number;
}

export const DEFAULT_THEME: ThemePreferences = {
  theme: "system", custom_theme: "", override_group_theme: 0,
};

export function isThemeName(value: unknown, custom = true): value is ThemeName {
  return typeof value === "string" && THEME_NAMES.some((name) => name === value) &&
    (custom || value !== "custom");
}

const COLORS = [
  "base-100", "base-200", "base-300", "base-content",
  "primary", "primary-content", "secondary", "secondary-content",
  "accent", "accent-content", "neutral", "neutral-content",
  "info", "info-content", "success", "success-content",
  "warning", "warning-content", "error", "error-content",
];
const SIZES = ["--radius-selector", "--radius-field", "--radius-box", "--size-selector", "--size-field", "--border"];

function isThemeProperty(key: string) {
  return COLORS.some((color) => key === `--color-${color}`) ||
    SIZES.includes(key) || ["--depth", "--noise", "color-scheme"].includes(key);
}

// Accept the DaisyUI generator's variable block, never executable or page-wide CSS.
function readCustomTheme(css: unknown, clean: boolean): Record<string, string> {
  if (typeof css !== "string" || !css.trim() || css.length > 16000) {
    throw new Error("Paste a DaisyUI theme (up to 16,000 characters).");
  }
  let input = css.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (clean) {
    const blocks = [...input.matchAll(/(?:@plugin\s+["']daisyui\/theme["']|:root|\[data-theme=["'][\w-]+["']\])\s*\{[^{}]*\}/g)];
    if (blocks.length > 1) throw new Error("Paste only one theme at a time.");
    if (blocks.length === 1) input = blocks[0][0];
  }
  const block = input.includes("{") ? input.slice(input.indexOf("{") + 1, input.lastIndexOf("}")) : input;
  const wrapper = input.includes("{") ? input.slice(0, input.indexOf("{")).trim() : "";
  if (wrapper && !/^(?:@plugin\s+["']daisyui\/theme["']|:root|\[data-theme=["'][\w-]+["']\])$/.test(wrapper)) {
    throw new Error("Use a DaisyUI theme variable block, not page styles.");
  }
  if (input.includes("{") && !/^\s*;?\s*$/.test(input.slice(input.lastIndexOf("}") + 1))) {
    throw new Error("Only one theme block is allowed.");
  }
  const variables: Record<string, string> = {};
  for (const declaration of block.split(";").map((part) => part.trim()).filter(Boolean)) {
    const colon = declaration.indexOf(":");
    const key = declaration.slice(0, colon).trim();
    let value = declaration.slice(colon + 1).trim();
    if (clean && !isThemeProperty(key)) continue;
    if (["name", "default", "prefersdark"].includes(key)) {
      if (!/^(?:["'][\w-]+["']|true|false)$/.test(value)) throw new Error(`Invalid ${key}.`);
      continue;
    }
    let valid = false;
    if (COLORS.some((color) => key === `--color-${color}`)) {
      valid = /^#[0-9a-f]{3}(?:[0-9a-f]{1}|[0-9a-f]{3}|[0-9a-f]{5})?$/i.test(value) ||
        /^(?:oklch|oklab|rgb|rgba|hsl|hsla|lab|lch)\([\d\s.,%+/-]+\)$/i.test(value) ||
        /^(?:transparent|black|white)$/.test(value);
    } else if (SIZES.includes(key)) {
      valid = /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:rem|px))$/.test(value) && parseFloat(value) <= 100;
    } else if (["--depth", "--noise"].includes(key)) {
      valid = /^[01]$/.test(value);
    } else if (key === "color-scheme") {
      value = value.replace(/^(["'])(light|dark|light dark)\1$/, "$2");
      valid = /^(?:light|dark|light dark)$/.test(value);
    }
    if (!valid) throw new Error(`Unsupported or invalid theme declaration: ${key || declaration}`);
    variables[key] = value;
  }
  if (!COLORS.every((color) => variables[`--color-${color}`])) {
    throw new Error("Include all 20 DaisyUI color variables from the theme generator.");
  }
  return variables;
}

export function parseCustomTheme(css: unknown): Record<string, string> {
  return readCustomTheme(css, false);
}

export function normalizeCustomTheme(css: unknown): string {
  return Object.entries(readCustomTheme(css, true))
    .map(([key, value]) => `${key}: ${value};`).join("\n");
}

export function validateThemePreferences(body: Record<string, unknown>) {
  if (body.theme !== undefined && !isThemeName(body.theme)) throw new Error("Invalid theme.");
  if (body.override_group_theme !== undefined && body.override_group_theme !== 0 && body.override_group_theme !== 1) {
    throw new Error("Invalid group theme override.");
  }
  if (body.custom_theme !== undefined && body.custom_theme !== "") parseCustomTheme(body.custom_theme);
  if (body.theme === "custom") parseCustomTheme(body.custom_theme);
}
