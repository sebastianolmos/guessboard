import { useEffect, useState } from 'react';
import {
  getDefaultBrowserFontSet,
  loadThemeBrowserFonts,
  requiresThemeBrowserFonts,
} from '../browser/themeBrowserFonts';
import type { SheetThemeSelection } from '../domain/sheetTheme';

export type ThemeBrowserFontStatus = 'loading' | 'ready' | 'error';

function themeKey(selection: SheetThemeSelection): string {
  return `${selection.id}:${selection.revision}`;
}

/**
 * Tracks the selected theme's browser print faces. A request is only applied
 * while it is still the current selection, so stale loads are ignored.
 */
export function useThemeBrowserFontStatus(
  selection: SheetThemeSelection,
  retryToken: number,
): ThemeBrowserFontStatus {
  const key = themeKey(selection);
  const id = selection.id;
  const revision = selection.revision;
  const requiresFonts =
    requiresThemeBrowserFonts(selection) && getDefaultBrowserFontSet() !== null;
  const attemptKey = `${key}#${retryToken}`;
  const [loadedKeys, setLoadedKeys] = useState<Set<string>>(
    () => new Set<string>(),
  );
  const [result, setResult] = useState<{
    attemptKey: string;
    status: 'ready' | 'error';
  } | null>(null);

  useEffect(() => {
    if (!requiresFonts || loadedKeys.has(key)) {
      return undefined;
    }

    let cancelled = false;

    void loadThemeBrowserFonts({ id, revision })
      .then(() => {
        if (cancelled) {
          return;
        }

        setLoadedKeys((previous) => {
          const next = new Set(previous);
          next.add(key);
          return next;
        });
        setResult({ attemptKey, status: 'ready' });
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        setResult({ attemptKey, status: 'error' });
      });

    return () => {
      cancelled = true;
    };
  }, [attemptKey, id, key, loadedKeys, requiresFonts, revision]);

  if (!requiresFonts || loadedKeys.has(key)) {
    return 'ready';
  }

  if (result?.attemptKey === attemptKey) {
    return result.status;
  }

  return 'loading';
}
