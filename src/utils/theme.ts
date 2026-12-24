export type ThemePreference = 'system' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'ennvo_theme_mode';

export function normalizeThemePreference(raw: unknown): ThemePreference {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'dark' || val === 'light' || val === 'system') {
    return val;
  }
  return 'system';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean = getSystemPrefersDark()
): EffectiveTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function applyDocumentTheme(effective: EffectiveTheme): void {
  if (typeof document === 'undefined') return;
  try {
    const isDark = effective === 'dark';
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = effective;
    const isStaticPage = !document.querySelector('#root');
    if (isStaticPage) {
      root.style.backgroundColor = isDark ? '#07090d' : '#f7f9fc';
    } else {
      root.style.backgroundColor = isDark ? '#000000' : '#ffffff';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#07090d' : '#0ea5e9');
    }
  } catch {}
}
