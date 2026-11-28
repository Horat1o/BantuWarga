export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_THEME_KEY = 'bantuwarga_theme_mode_v1';

type ThemeListener = (mode: ThemeMode, resolved: ResolvedTheme) => void;

class ThemeService {
  private mode: ThemeMode = 'system';
  private listeners = new Set<ThemeListener>();
  private mediaQuery: MediaQueryList | null = null;

  constructor() {
    this.mode = this.loadMode();
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      this.mediaQuery.addEventListener('change', () => {
        if (this.mode === 'system') {
          this.applyAndNotify();
        }
      });
    }
    this.applyDomTheme();
  }

  private loadMode(): ThemeMode {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        return saved;
      }
    } catch {
      // Abaikan jika localStorage tidak tersedia.
    }
    return 'system';
  }

  get currentMode(): ThemeMode {
    return this.mode;
  }

  get resolvedTheme(): ResolvedTheme {
    if (this.mode === 'dark') return 'dark';
    if (this.mode === 'light') return 'light';
    const prefersDark = this.mediaQuery?.matches ?? false;
    return prefersDark ? 'dark' : 'light';
  }

  setMode(nextMode: ThemeMode): void {
    this.mode = nextMode;
    try {
      localStorage.setItem(STORAGE_THEME_KEY, nextMode);
    } catch {
      // Abaikan jika penyimpanan lokal diblokir.
    }
    this.applyAndNotify();
  }

  private applyDomTheme(): void {
    if (typeof document === 'undefined') return;
    const isDark = this.resolvedTheme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', isDark ? '#020617' : '#0F172A');
    }
  }

  private applyAndNotify(): void {
    this.applyDomTheme();
    const resolved = this.resolvedTheme;
    for (const listener of this.listeners) {
      listener(this.mode, resolved);
    }
  }

  subscribe(listener: ThemeListener): () => void {
    this.listeners.add(listener);
    listener(this.mode, this.resolvedTheme);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const themeService = new ThemeService();
