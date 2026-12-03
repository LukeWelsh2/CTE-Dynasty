// Theme preference (design system v4: Light is the default; the theme control offers Light · Dark · Match Phone).
// Pure, so the kit's ThemeToggle and the unit tests share it. The inline `themeScript` in src/app/layout.tsx runs before
// first paint and must give the same answer: 'dark' → dark; 'system' → the phone's / OS setting; anything else,
// including no stored value, → light.

export type ThemePref = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

/** localStorage key the inline script and the ThemeToggle read and write. */
export const THEME_STORAGE_KEY = "cte-theme";

/** The browser-UI colour per theme (`<meta id="cte-theme-color" name="theme-color">`): the page colour. */
export const THEME_COLOR: Record<ResolvedTheme, string> = { light: "#ffffff", dark: "#0b0b0c" };

/** The three choices, in the order the control shows them (Title Case labels). */
export const THEME_OPTIONS: readonly { value: ThemePref; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match Phone" },
];

/** A stored value → a preference. Unknown or missing values are 'light' (the default). */
export function parseThemePref(stored: string | null | undefined): ThemePref {
  return stored === "dark" || stored === "system" ? stored : "light";
}

/** The theme to show for a stored preference and the OS setting (`prefers-color-scheme: dark`). */
export function resolveTheme(pref: string | null | undefined, prefersDark: boolean): ResolvedTheme {
  return pref === "dark" || (pref === "system" && prefersDark) ? "dark" : "light";
}
