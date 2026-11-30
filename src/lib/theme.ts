export type ThemeMode = 'light' | 'dark' | 'system';

const KEY = 'kaffiika-theme';

export function getThemeMode(): ThemeMode {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
}

export function getResolvedTheme(mode: ThemeMode = getThemeMode()): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyThemeMode(mode: ThemeMode) {
  localStorage.setItem(KEY, mode);
  const resolved = getResolvedTheme(mode);
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  document.documentElement.dataset.theme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#050505' : '#065AA7');
}

export function initThemeListener(onChange: () => void) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = () => { if (getThemeMode() === 'system') { applyThemeMode('system'); onChange(); } };
  mq.addEventListener?.('change', handler);
  return () => mq.removeEventListener?.('change', handler);
}
