import { useEffect, useState } from 'react';
import {
  themeService,
  type ResolvedTheme,
  type ThemeMode,
} from '../services/themeService';

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => themeService.currentMode);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(
    () => themeService.resolvedTheme,
  );

  useEffect(() => {
    return themeService.subscribe((nextMode, nextResolved) => {
      setMode(nextMode);
      setResolvedTheme(nextResolved);
    });
  }, []);

  return {
    mode,
    resolvedTheme,
    isDark: resolvedTheme === 'dark',
    setThemeMode: (nextMode: ThemeMode) => themeService.setMode(nextMode),
  };
}
