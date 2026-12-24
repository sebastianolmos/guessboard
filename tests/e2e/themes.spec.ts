import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import {
  THEME_CHOICES,
  chooseTheme,
  readDraftSnapshot,
  readDraftTheme,
  type ThemeId,
} from './themeHelpers';

const THEME_PRINT_FONTS: Record<Exclude<ThemeId, 'none'>, readonly string[]> = {
  mystery: ['Fredoka-SemiBold', 'Fredoka-Bold'],
  explorers: ['Nunito-ExtraBold', 'Baloo2-ExtraBold'],
  stickers: ['Fredoka-Bold', 'LilitaOne'],
  galaxy: ['BarlowSemiCondensed-Bold', 'BarlowCondensed-BlackItalic'],
  classic: ['AtkinsonHyperlegible-Bold', 'Nunito-ExtraBold'],
};

async function createCanvasImage(
  page: Page,
  width: number,
  height: number,
  color = '#16a34a',
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ width, height, color }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('Canvas 2D context unavailable.');
      }

      context.fillStyle = color;
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL('image/png');
    },
    { width, height, color },
  );
  const encoded = dataUrl.split(',')[1];

  if (!encoded) {
    throw new Error('Image data URL was empty.');
  }

  return Buffer.from(encoded, 'base64');
}

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

async function importFiles(
  page: Page,
  files: readonly { name: string; mimeType: string; buffer: Buffer }[],
) {
  await page.locator('input[type="file"][multiple]').setInputFiles([...files]);
  await expect(
    page.getByText(
      files.length === 1
        ? 'Añadiste un personaje. Ya tienes 1 de 24.'
        : `Añadiste ${files.length} personajes. Ya tienes ${Math.min(files.length, 24)} de 24.`,
    ),
  ).toBeVisible({ timeout: 30_000 });
}

async function importCompleteBoard(page: Page, prefix = 'P') {
  const png = await createCanvasImage(page, 600, 400);
  const names = Array.from(
    { length: 24 },
    (_, index) => `${prefix}${String(index + 1).padStart(2, '0')}`,
  );
  await importFiles(
    page,
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  return names;
}

async function downloadSheetPdf(page: Page): Promise<Buffer> {
  const button = page.getByRole('button', {
    name: /^(Descargar PDF|Descargar de nuevo|Reintentar)$/,
  });
  await expect(button).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await button.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('guessboard-lamina.pdf');
  const path = await download.path();
  expect(path).not.toBeNull();
  return readFile(path!);
}

async function pdfBaseFonts(bytes: Buffer): Promise<string[]> {
  const document = await PDFDocument.load(bytes);
  const names = new Set<string>();

  for (const page of document.getPages()) {
    const fontDict = page.node.Resources()?.lookup(PDFName.of('Font'), PDFDict);

    if (!fontDict) {
      continue;
    }

    for (const [, value] of fontDict.entries()) {
      const fontObject = document.context.lookup(value, PDFDict);
      const baseFont = fontObject.get(PDFName.of('BaseFont'))?.toString() ?? '';
      if (baseFont) {
        names.add(baseFont);
      }
    }
  }

  return [...names];
}

function expectThemePdfFonts(themeId: ThemeId, baseFonts: string[]) {
  const allPrintNames = Object.values(THEME_PRINT_FONTS).flat();

  if (themeId === 'none') {
    expect(baseFonts.length).toBeGreaterThan(0);
    for (const baseFont of baseFonts) {
      expect(baseFont).toContain('Helvetica');
      for (const printName of allPrintNames) {
        expect(baseFont).not.toContain(printName);
      }
    }
    return;
  }

  const expected = THEME_PRINT_FONTS[themeId];

  for (const fontName of expected) {
    expect(baseFonts.some((baseFont) => baseFont.includes(fontName))).toBe(
      true,
    );
  }

  for (const baseFont of baseFonts) {
    expect(
      baseFont.includes('Helvetica') ||
        expected.some((fontName) => baseFont.includes(fontName)),
    ).toBe(true);
  }
}

async function saveProjectArchive(
  page: Page,
  projectName: string,
): Promise<Buffer> {
  const trigger = page.getByRole('button', { name: 'Proyecto', exact: true });
  await trigger.click();
  const menu = page.getByRole('menu', { name: 'Proyecto' });
  await menu.getByRole('menuitem', { name: 'Guardar proyecto' }).click();
  const dialog = page.getByRole('dialog', { name: 'Guardar proyecto' });
  await dialog.getByLabel('Nombre del proyecto').fill(projectName);
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Guardar proyecto' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`${projectName}.guessboard`);
  const path = await download.path();
  expect(path).not.toBeNull();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  return readFile(path!);
}

async function openProjectArchive(
  page: Page,
  projectName: string,
  buffer: Buffer,
) {
  const projectInput = page.getByLabel('Elegir archivo de proyecto');
  await projectInput.setInputFiles({
    name: `${projectName}.guessboard`,
    mimeType: 'application/zip',
    buffer,
  });
  const confirm = page.getByRole('alertdialog', {
    name: 'Confirmar apertura de proyecto',
  });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Abrir y reemplazar' }).click();
  await expect(
    page.getByText(`Proyecto «${projectName}» abierto.`),
  ).toBeVisible({ timeout: 30_000 });
}

test('defaults new work to Misterio, previews live on both sides and cancels without leaks', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await importCompleteBoard(page);
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const sheet = page.getByTestId('sheet-preview');
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(page.getByText('Misterio', { exact: true })).toBeVisible();
  await expect(page.getByText('Borrador guardado')).toBeVisible({
    timeout: 10_000,
  });
  await expect
    .poll(() => readDraftTheme(page))
    .toEqual({
      id: 'mystery',
      revision: 1,
    });

  await page.getByLabel('Título de la lámina').fill('Mis amigos');
  await page
    .getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' })
    .uncheck();
  await expect(page.getByText('Borrador guardado')).toBeVisible();

  const trigger = page.getByRole('button', { name: 'Cambiar tema' });
  await trigger.click();
  await expect(
    page.getByRole('radiogroup', { name: 'Elige un tema' }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Misterio' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Misterio' })).toBeFocused();
  await expect(page.getByLabel('Título de la lámina')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Descargar PDF' })).toHaveCount(
    0,
  );
  await expect(
    page.getByText('El tema se aplica a las dos láminas.'),
  ).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Exploradores' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Exploradores' })).toBeFocused();
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await expect(page.getByRole('button', { name: 'Usar tema' })).toBeEnabled();
  await expect
    .poll(() => readDraftTheme(page))
    .toEqual({
      id: 'mystery',
      revision: 1,
    });

  await page.getByRole('button', { name: 'Rojo' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');

  await page.getByRole('radio', { name: 'Galaxia' }).check();
  await expect(sheet).toHaveAttribute('data-theme', 'galaxy');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await expect(trigger).toBeFocused();
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Mis amigos',
  );
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await expect
    .poll(() => readDraftTheme(page))
    .toEqual({
      id: 'mystery',
      revision: 1,
    });

  await trigger.click();
  await page.getByRole('radio', { name: 'Exploradores' }).check();
  const apply = page.getByRole('button', { name: 'Usar tema' });
  await expect(apply).toBeEnabled();
  await apply.click();

  await expect(trigger).toBeFocused();
  await expect(page.getByText('Tema aplicado a las dos láminas')).toBeVisible();
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(page.getByText('Exploradores', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Azul' }).click();
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await expect
    .poll(() => readDraftSnapshot(page))
    .toEqual({
      theme: { id: 'explorers', revision: 1 },
      visibleSide: 'blue',
      sheetTitle: 'Mis amigos',
      colorGridLines: false,
    });

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  const reloaded = page.getByTestId('sheet-preview');
  await expect(reloaded).toHaveAttribute('data-theme', 'explorers');
  await expect(reloaded).toHaveAttribute('data-side', 'blue');
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Mis amigos',
  );
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await expect(page.getByText('Exploradores', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('theme picker touch', () => {
  test.use({ hasTouch: true });

  test('taps a sample in the mobile bottom sheet and applies it to both sides', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await importCompleteBoard(page);
    await navigation(page).getByRole('button', { name: 'Lámina' }).click();

    const sheet = page.getByTestId('sheet-preview');
    await expect(sheet).toHaveAttribute('data-theme', 'mystery');
    await page.getByRole('button', { name: 'Cambiar tema' }).tap();
    const panel = page.locator('aside[aria-label="Elige un tema"]');
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole('button', { name: 'Usar tema' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          document.body.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    await page.locator('[data-theme-choice="stickers"]').tap();
    await expect(page.getByRole('radio', { name: 'Stickers' })).toBeChecked();
    await expect(sheet).toHaveAttribute('data-theme', 'stickers');
    const apply = page.getByRole('button', { name: 'Usar tema' });
    await expect(apply).toBeEnabled();
    await apply.tap();
    await expect(
      page.getByRole('button', { name: 'Cambiar tema' }),
    ).toBeFocused();
    await expect(sheet).toHaveAttribute('data-theme', 'stickers');
    await page.getByRole('button', { name: 'Rojo' }).tap();
    await expect(sheet).toHaveAttribute('data-side', 'red');
    await expect(sheet).toHaveAttribute('data-theme', 'stickers');
  });
});

test('previews fit warnings, keeps invalid names editable and directs corrections after applying a theme', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await importCompleteBoard(page);
  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Posición 1: P01' }).click();
  await page.getByLabel('Nombre completo').fill('Sofía Wenceslao');
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const sheet = page.getByTestId('sheet-preview');
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeDisabled();
  await expect(
    page.getByText(/^Hay 1 personaje con etiquetas que no se pueden imprimir/),
  ).toBeVisible();
  await expect(sheet.locator('[data-role="blocker-text"]')).not.toHaveCount(0);
  await expect(sheet.locator('[data-role="blocker-text"]').first()).toHaveText(
    'No cabe',
  );

  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  await expect(
    page.getByText(/^Con este tema hay 1 personaje con etiquetas/),
  ).toBeVisible();
  await expect(sheet.locator('[data-role="blocker-text"]')).not.toHaveCount(0);
  await page.getByRole('radio', { name: 'Sin tema' }).check();
  await expect(
    page.getByText(/^Con este tema hay 1 personaje con etiquetas/),
  ).toHaveCount(0);
  const apply = page.getByRole('button', { name: 'Usar tema' });
  await expect(apply).toBeEnabled();
  await apply.click();

  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeEnabled();
  await expect(sheet).not.toHaveAttribute('data-theme');
  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page
    .getByRole('button', { name: 'Posición 1: Sofía Wenceslao' })
    .click();
  await expect(page.getByLabel('Nombre completo')).toHaveValue(
    'Sofía Wenceslao',
  );

  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  await page.getByRole('radio', { name: 'Misterio' }).check();
  await expect(apply).toBeEnabled();
  await apply.click();

  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeDisabled();
  await expect(
    page.getByText(/^Hay 1 personaje con etiquetas que no se pueden imprimir/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Corregir nombres' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeVisible();
  const nameInput = page.getByLabel('Nombre completo');
  await expect(nameInput).toHaveValue('Sofía Wenceslao');
  await expect(nameInput).toBeFocused();
  await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
  await nameInput.fill('Sofía');
  await page.getByRole('button', { name: 'Volver a mi lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  await expect(page.getByTestId('sheet-preview')).toHaveAttribute(
    'data-theme',
    'mystery',
  );
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeEnabled();
});

test('exercises every theme through UI, reload, project reopen and PDF export', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const png = await createCanvasImage(page, 96, 64, '#0ea5e9');
  const names = Array.from(
    { length: 24 },
    (_, index) => `P${String(index + 1).padStart(2, '0')}`,
  );
  await importFiles(
    page,
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await page.getByLabel('Título de la lámina').fill('Mi colección');

  const archives = new Map<ThemeId, Buffer>();

  for (const choice of THEME_CHOICES) {
    await chooseTheme(page, choice.id);
    const sheet = page.getByTestId('sheet-preview');

    if (choice.id === 'none') {
      await expect(sheet).not.toHaveAttribute('data-theme');
    } else {
      await expect(sheet).toHaveAttribute('data-theme', choice.id);
      await expect(sheet).toHaveAttribute('data-theme-revision', '1');
    }
    await expect(page.getByText(choice.name, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Rojo' }).click();
    await expect(sheet).toHaveAttribute('data-side', 'red');
    if (choice.id !== 'none') {
      await expect(sheet).toHaveAttribute('data-theme', choice.id);
    }
    await page.getByRole('button', { name: 'Azul' }).click();
    await expect(sheet).toHaveAttribute('data-side', 'blue');

    const pdfBytes = await downloadSheetPdf(page);
    const document = await PDFDocument.load(pdfBytes);
    expect(document.getPageCount()).toBe(2);
    expectThemePdfFonts(choice.id, await pdfBaseFonts(pdfBytes));

    const projectName = `Tema ${choice.name}`;
    const archive = await saveProjectArchive(page, projectName);
    archives.set(choice.id, archive);
    const zip = await JSZip.loadAsync(archive);
    const manifest = JSON.parse(
      await zip.file('manifest.json')!.async('string'),
    ) as { version: number; theme?: { id: string; revision: number } };

    if (choice.id === 'none') {
      expect(manifest.version).toBe(1);
      expect(manifest.theme).toBeUndefined();
    } else {
      expect(manifest.version).toBe(2);
      expect(manifest.theme).toEqual({ id: choice.id, revision: 1 });
    }

    await expect(page.getByText('Borrador guardado')).toBeVisible({
      timeout: 10_000,
    });
    await expect
      .poll(() => readDraftTheme(page))
      .toEqual({ id: choice.id, revision: 1 });
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Lámina' }),
    ).toBeVisible();
    const reloaded = page.getByTestId('sheet-preview');
    if (choice.id === 'none') {
      await expect(reloaded).not.toHaveAttribute('data-theme');
    } else {
      await expect(reloaded).toHaveAttribute('data-theme', choice.id);
    }
    await expect(page.getByLabel('Título de la lámina')).toHaveValue(
      'Mi colección',
    );
    await expect(page.getByText(choice.name, { exact: true })).toBeVisible();
  }

  for (const choice of THEME_CHOICES) {
    const projectName = `Tema ${choice.name}`;
    await openProjectArchive(page, projectName, archives.get(choice.id)!);
    const sheet = page.getByTestId('sheet-preview');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Lámina' }),
    ).toBeVisible();
    if (choice.id === 'none') {
      await expect(sheet).not.toHaveAttribute('data-theme');
    } else {
      await expect(sheet).toHaveAttribute('data-theme', choice.id);
    }
    await expect(page.getByText(choice.name, { exact: true })).toBeVisible();
    await expect(page.getByLabel('Título de la lámina')).toHaveValue(
      'Mi colección',
    );
  }

  expect(errors).toEqual([]);
});
