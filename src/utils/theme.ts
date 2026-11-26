// The colour theme: dark (the default), light, or following the device's setting. Kept in
// this browser; index.html and lab.html apply it before the page draws, so it never flashes.

export type Theme = 'dark' | 'light' | 'system'
export const THEME_KEY = 'grimoire-theme'
export const THEMES: { value: Theme; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Parchment' },
  { value: 'system', label: 'Follow device' },
]

export function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY)
    return t === 'light' || t === 'system' ? t : 'dark'
  } catch {
    return 'dark'
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // storage blocked: the theme still applies until the page is reloaded
  }
}
