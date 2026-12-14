export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "twa-theme";
export const DEFAULT_THEME_PREFERENCE: ThemePreference = "system";

export function normalizeThemePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" || value === "system"
    ? value
    : DEFAULT_THEME_PREFERENCE;
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark = false): ResolvedTheme {
  return preference === "system" ? (systemPrefersDark ? "dark" : "light") : preference;
}

/** Literal, standalone browser code: never serialize a bundled function into the head. */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){var preference="system";var dark=false;try{var stored=window.localStorage.getItem("twa-theme");if(stored==="light"||stored==="dark"||stored==="system")preference=stored;}catch(_){}if(preference==="system"){try{dark=!!window.matchMedia("(prefers-color-scheme: dark)").matches;}catch(_){}}document.documentElement.setAttribute("data-theme",preference==="system"?(dark?"dark":"light"):preference);})();`;
