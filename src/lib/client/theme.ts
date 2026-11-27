export const THEME_KEY = "trend-gap-radar.theme";
export type Theme = "system" | "light" | "dark";

export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === "dark" || value === "light") return value;
  } catch { /* The system theme also works with storage disabled. */ }
  return "system";
}

// Runs in the document head before the first paint. CSS follows the system
// preference itself, including changes while the page is open.
export const themeScript = `try{var m=localStorage.getItem("${THEME_KEY}");document.documentElement.dataset.theme=(m==="light"||m==="dark")?m:"system"}catch{}`;
