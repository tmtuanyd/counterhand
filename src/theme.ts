/** The visitor's choice of light or dark. A cookie, so the server's first page already has the right colours. */
export const THEME_COOKIE = "counterhand_theme";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function toTheme(value: string | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? "system";
}
