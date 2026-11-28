import { useEffect, useId, useRef, useState } from "react";
import { BUILTIN_THEMES, DEFAULT_THEME, normalizeCustomTheme, type ThemeName, type ThemePreferences } from "../../../server/src/app/utils/themes";
import { useAppData } from "../context/AppDataContext";
import { useThemePreview } from "../context/ThemeContext";
import type { Group } from "../types";

export default function ThemeSettingsCard({ group }: { group?: Group }) {
  const { profile, saveProfile, saveGroupTheme } = useAppData();
  const preview = useThemePreview();
  const id = useId();
  const menu = useRef<HTMLDetailsElement>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [css, setCss] = useState(profile.custom_theme || "");
  const [selected, setSelected] = useState<ThemeName>((group ? group.theme : profile.theme) || "system");
  const [override, setOverride] = useState(!!profile.override_group_theme);
  const preferences: ThemePreferences = {
    ...DEFAULT_THEME, theme: profile.theme || "system",
    custom_theme: profile.custom_theme || "", override_group_theme: profile.override_group_theme || 0,
  };

  useEffect(() => {
    setSelected((group ? group.theme : profile.theme) || "system");
    setCss(profile.custom_theme || "");
    setOverride(!!profile.override_group_theme);
  }, [group, profile.theme, profile.custom_theme, profile.override_group_theme]);
  useEffect(() => () => preview(null), [preview]);

  const save = async (next: ThemePreferences) => {
    setMessage("");
    setSaving(true);
    try {
      if (next.theme === "custom") {
        next = { ...next, custom_theme: normalizeCustomTheme(next.custom_theme) };
        setCss(next.custom_theme);
      }
      setSelected(next.theme);
      setOverride(!!next.override_group_theme);
      preview(group ? { groupTheme: next.theme } : { profile: next });
      if (group) await saveGroupTheme(group.id, next.theme);
      else await saveProfile({ ...profile, ...next });
      setMessage("Theme saved. Offline changes sync when you reconnect.");
    } catch (error) {
      console.error("[theme] Saving theme failed", error);
      setSelected((group ? group.theme : profile.theme) || "system");
      setOverride(!!profile.override_group_theme);
      setMessage(error instanceof Error ? error.message : "Could not save theme. Try again.");
    } finally {
      preview(null);
      setSaving(false);
    }
  };

  return (
    <section className="card card-border bg-base-100 rounded-md w-full" aria-labelledby={id}>
      <div className="card-body p-3 md:p-4 gap-3">
        <h2 id={id} className="card-title text-base">{group ? "Group theme" : "Appearance"}</h2>
        <p className="text-sm text-base-content/70">
          {group ? "Applies to this group's pages for members who follow group themes." : "Your theme applies outside groups. Choose whether to use it in groups too."}
        </p>
        <details ref={menu} className="dropdown w-fit" onKeyDown={(event) => {
          if (event.key === "Escape" && menu.current) {
            menu.current.open = false;
            menu.current.querySelector("summary")?.focus();
          }
        }}>
          <summary className={`btn btn-sm ${saving ? "btn-disabled" : ""}`} aria-disabled={saving}
            onClick={(event) => { if (saving) event.preventDefault(); }}
            aria-label={`Choose ${group ? "group " : ""}theme: ${selected}`}>
            Theme: {selected === "system" ? (group ? "Follow personal theme" : "System") : selected}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <ul className="dropdown-content menu bg-base-100 border border-base-300 rounded-box shadow-lg z-30 w-64 max-h-80 overflow-y-auto flex-nowrap mt-2 p-2" aria-label="Themes">
            {(["system", ...BUILTIN_THEMES, ...(!group ? ["custom"] : [])] as ThemeName[]).map((theme) => (
              <li key={theme}>
                <button type="button" disabled={saving} aria-pressed={selected === theme}
                  className={selected === theme ? "menu-active" : ""}
                  onClick={() => {
                    if (menu.current) menu.current.open = false;
                    if (theme === "custom" && !css.trim()) {
                      setSelected("custom");
                      return;
                    }
                    void save({ ...preferences, theme, custom_theme: css });
                  }}>
                  <span className="grow">{theme === "system" ? (group ? "Follow personal theme" : "System") : theme[0].toUpperCase() + theme.slice(1)}</span>
                  {theme !== "custom" && theme !== "system" && (
                    <span data-theme={theme} className="flex flex-none gap-1 bg-base-100 rounded px-1 py-1" aria-hidden="true">
                      <span className="bg-primary size-3 rounded-full" />
                      <span className="bg-secondary size-3 rounded-full" />
                      <span className="bg-accent size-3 rounded-full" />
                      <span className="bg-neutral size-3 rounded-full" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </details>
        {!group && (
          <label className="label whitespace-normal justify-start gap-3">
            <input type="checkbox" className="checkbox checkbox-sm" checked={override}
              disabled={saving} onChange={(event) => void save({ ...preferences, override_group_theme: event.target.checked ? 1 : 0 })} />
            Always use my theme, even in groups
          </label>
        )}
        {!group && selected === "custom" && (
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-css`} className="text-sm font-medium">Custom DaisyUI theme CSS</label>
            <p id={`${id}-help`} className="text-sm text-base-content/70">
              Paste a theme from the <a className="link" href="https://daisyui.com/theme-generator/" target="_blank" rel="noreferrer">DaisyUI theme generator</a>.
              Pasted exports are cleaned automatically: only supported theme declarations
              are kept. Imports and page styles are removed; invalid theme values are rejected.
            </p>
            <textarea id={`${id}-css`} aria-describedby={`${id}-help`} className="textarea w-full min-h-48 font-mono text-sm"
              value={css} maxLength={16000} onChange={(event) => setCss(event.target.value)} spellCheck={false}
              onPaste={(event) => {
                const input = event.currentTarget;
                const pasted = event.clipboardData.getData("text");
                const next = css.slice(0, input.selectionStart) + pasted + css.slice(input.selectionEnd);
                try {
                  const cleaned = normalizeCustomTheme(next);
                  event.preventDefault();
                  setCss(cleaned);
                  setMessage("Pasted theme cleaned. Only supported declarations were kept. Apply and save to use it.");
                } catch (error) {
                  console.error("[theme] Could not clean pasted theme", error);
                  setMessage(error instanceof Error ? error.message : "Could not clean pasted theme");
                }
              }} />
            <button type="button" className="btn btn-sm btn-primary self-start" disabled={saving} onClick={() => {
              try {
                const cleaned = normalizeCustomTheme(css);
                void save({ ...preferences, theme: "custom", custom_theme: cleaned });
              } catch (error) {
                console.error("[theme] Invalid custom theme", error);
                setMessage(error instanceof Error ? error.message : "Invalid custom theme");
              }
            }}>Apply and save custom theme</button>
          </div>
        )}
        {group && !!profile.override_group_theme && (
          <p className="text-sm text-base-content/70">Your personal override is enabled, so this group theme will not change your view.</p>
        )}
        <p role="status" aria-live="polite" className="text-sm">{saving ? "Saving theme..." : message}</p>
      </div>
    </section>
  );
}
