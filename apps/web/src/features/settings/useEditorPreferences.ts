import { useMemo, useState } from 'react';

export const editorFontSizes = [12, 14, 16, 18] as const;

export type EditorPreferences = {
  theme: 'light' | 'dark';
  fontSize: (typeof editorFontSizes)[number];
};

const defaults: EditorPreferences = { theme: 'light', fontSize: 14 };

function storageKey(userId: string) {
  return `codeclass:editor-preferences:${userId}`;
}

function readPreferences(userId: string): EditorPreferences {
  try {
    const stored = localStorage.getItem(storageKey(userId));
    if (stored === null) return defaults;
    const { theme, fontSize } = JSON.parse(
      stored,
    ) as Partial<EditorPreferences>;
    return {
      theme: theme === 'dark' ? 'dark' : defaults.theme,
      fontSize:
        editorFontSizes.find((size) => size === fontSize) ?? defaults.fontSize,
    };
  } catch {
    return defaults;
  }
}

export function useEditorPreferences(userId?: string) {
  const stored = useMemo(
    () => (userId ? readPreferences(userId) : defaults),
    [userId],
  );
  const [changes, setChanges] = useState<Record<string, EditorPreferences>>({});
  const preferences = (userId && changes[userId]) || stored;

  function savePreferences(next: EditorPreferences) {
    if (!userId) return false;
    setChanges((current) => ({ ...current, [userId]: next }));
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }

  return { preferences, savePreferences };
}
