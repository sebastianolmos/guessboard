import { expect, type Page } from '@playwright/test';

export const THEME_CHOICES = [
  { id: 'mystery', name: 'Misterio', note: null },
  { id: 'explorers', name: 'Exploradores', note: null },
  { id: 'stickers', name: 'Stickers', note: null },
  { id: 'galaxy', name: 'Galaxia', note: null },
  { id: 'classic', name: 'Clásico', note: 'Menos tinta' },
  { id: 'none', name: 'Sin tema', note: 'Diseño original' },
] as const;

export type ThemeId = (typeof THEME_CHOICES)[number]['id'];

export function themeName(id: ThemeId): string {
  return THEME_CHOICES.find((choice) => choice.id === id)!.name;
}

export async function chooseTheme(page: Page, id: ThemeId): Promise<void> {
  const name = themeName(id);
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  const radio = page.getByRole('radio', { name, exact: true });
  await radio.check();
  const apply = page.getByRole('button', { name: 'Usar tema' });
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(
    page.getByRole('button', { name: 'Cambiar tema' }),
  ).toBeFocused();
}

export interface StoredDraftState {
  theme: { id: string; revision: number } | null;
  visibleSide: string | null;
  sheetTitle: string | null;
  colorGridLines: boolean | null;
}

async function readDraftState(
  page: Page,
  fields: 'theme' | 'full',
): Promise<unknown> {
  return page.evaluate(
    (mode) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('guessboard', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction(['draft'], 'readonly');
          const get = transaction.objectStore('draft').get('current');
          get.onerror = () => {
            database.close();
            reject(get.error);
          };
          get.onsuccess = () => {
            database.close();
            const snapshot = get.result as
              | {
                  theme?: { id: string; revision: number };
                  visibleSide?: string;
                  sheetTitle?: string;
                  colorGridLines?: boolean;
                }
              | undefined;
            if (mode === 'theme') {
              resolve(snapshot?.theme ?? null);
              return;
            }
            resolve({
              theme: snapshot?.theme ?? null,
              visibleSide: snapshot?.visibleSide ?? null,
              sheetTitle: snapshot?.sheetTitle ?? null,
              colorGridLines: snapshot?.colorGridLines ?? null,
            });
          };
        };
      }),
    fields,
  );
}

export async function readDraftTheme(
  page: Page,
): Promise<{ id: string; revision: number } | null> {
  return (await readDraftState(page, 'theme')) as {
    id: string;
    revision: number;
  } | null;
}

export async function readDraftSnapshot(page: Page): Promise<StoredDraftState> {
  return (await readDraftState(page, 'full')) as StoredDraftState;
}
