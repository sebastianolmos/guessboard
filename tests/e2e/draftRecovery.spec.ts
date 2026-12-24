import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';

async function createCanvasImage(
  page: Page,
  width: number,
  height: number,
  color: string,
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

async function importImages(
  page: Page,
  images: readonly {
    name: string;
    color: string;
  }[],
) {
  const files = [];

  for (const image of images) {
    files.push({
      name: `${image.name}.png`,
      mimeType: 'image/png',
      buffer: await createCanvasImage(page, 600, 400, image.color),
    });
  }

  await page.locator('input[type="file"][multiple]').setInputFiles(files);
  await expect(
    page.getByText(
      images.length === 1
        ? `Añadiste un personaje. Ya tienes ${Math.min(images.length, 24)} de 24.`
        : `Añadiste ${images.length} personajes. Ya tienes ${Math.min(images.length, 24)} de 24.`,
    ),
  ).toBeVisible({ timeout: 30_000 });
}

function slotItem(page: Page, position: number) {
  return page
    .getByRole('list', { name: 'Personajes de la lámina' })
    .locator(`[data-slot-position="${position}"]`);
}

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

async function openPrintHelp(page: Page) {
  const details = page.locator('details', { hasText: 'Cómo imprimir' });
  if (!(await details.evaluate((element) => element.hasAttribute('open')))) {
    await details.locator('summary').click();
  }
}

test('autosaves locally, restores after reload and can discard the draft', async ({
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

  await page.goto('/');
  const names = Array.from(
    { length: 24 },
    (_, index) => `P${String(index + 1).padStart(2, '0')}`,
  );
  const png = await createCanvasImage(page, 600, 400, '#16a34a');
  await page.locator('input[type="file"][multiple]').setInputFiles(
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await expect(
    page.getByText('Añadiste 24 personajes. Ya tienes 24 de 24.'),
  ).toBeVisible({ timeout: 30_000 });

  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Posición 1: P01' }).click();
  await page.getByLabel('Nombre completo').fill('José Peña');
  await page.getByLabel('Zoom').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const sheet = page.getByTestId('sheet-preview');
  await sheet.locator('[data-cell-kind="main"][data-cell-index="0"]').click();
  await sheet.locator('[data-cell-kind="main"][data-cell-index="1"]').click();
  await page.getByRole('button', { name: 'Rojo' }).click();
  await page.getByLabel('Título de la lámina').fill('Animales');
  await page
    .getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' })
    .uncheck();
  await openPrintHelp(page);
  await page.getByRole('checkbox', { name: 'Incluir marcas de corte' }).check();
  await expect(page.getByText('Borrador guardado')).toBeVisible();

  await page.reload();

  await expect(page.getByText('Recuperamos tu borrador')).toBeVisible();
  await expect(page.getByText('Borrador guardado')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(
    page.getByText('24 de 24 personajes seleccionados'),
  ).toBeVisible();
  await expect(page.getByLabel('Título de la lámina')).toHaveValue('Animales');
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await openPrintHelp(page);
  await expect(
    page.getByRole('checkbox', { name: 'Incluir marcas de corte' }),
  ).toBeChecked();
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(sheet.locator('[data-role="title-text"]')).toHaveText(
    'Animales',
  );
  await expect(
    sheet.locator(
      '[data-role="label-text"][data-shape="main"][data-cell-index="1"]',
    ),
  ).toHaveText('José Peña');
  await expect(
    sheet.locator(
      'svg[data-role="cell-image"][data-shape="main"][data-cell-index="1"]',
    ),
  ).toBeVisible();
  await page.waitForFunction(() =>
    Array.from(
      document.querySelectorAll('[data-role="cell-image"] image'),
    ).every(
      (image) => image.getAttribute('href')?.startsWith('blob:') ?? false,
    ),
  );

  const downloadPromise = page.waitForEvent('download');
  const downloadButton = page.getByRole('button', {
    name: /^(Descargar PDF|Descargar de nuevo)$/,
  });
  await expect(downloadButton).toBeEnabled();
  await downloadButton.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('guessboard-lamina.pdf');
  const path = await download.path();
  expect(path).not.toBeNull();
  const pdfBytes = await readFile(path!);
  const pdfDocument = await PDFDocument.load(pdfBytes);
  expect(pdfDocument.getPageCount()).toBe(2);

  await page.getByRole('button', { name: 'Empezar una sesión nueva' }).click();
  await page.getByRole('button', { name: 'Borrar borrador y empezar' }).click();

  await expect(page.getByText('Recuperamos tu borrador')).toHaveCount(0);
  await expect(page.getByText('Borrador guardado')).toHaveCount(0);
  await expect(page.getByText('0 de 24')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeFocused();

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  await expect(page.getByText('Recuperamos tu borrador')).toHaveCount(0);
  await expect(page.getByText('0 de 24')).toBeVisible();
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(page.getByTestId('sheet-preview')).toHaveAttribute(
    'data-theme',
    'mystery',
  );
  expect(errors).toEqual([]);
});

test('works in memory with a clear warning when browser draft storage is unavailable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto('/');
  await importImages(page, [{ name: 'foto', color: '#16a34a' }]);

  await expect(
    page.getByText(
      'Este navegador no permite guardar el borrador; si recargas la página se perderá el trabajo.',
    ),
  ).toBeVisible();
  await expect(page.getByText('No se puede guardar')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 4, name: 'foto' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Guardar proyecto' }).click();
  const saveDialog = page.getByRole('dialog', { name: 'Guardar proyecto' });
  await expect(saveDialog).toBeVisible();
  await saveDialog.getByLabel('Nombre del proyecto').fill('Copia local');
  await saveDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(saveDialog).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Proyecto', exact: true }),
  ).toBeFocused();
});

test('restores generic names and holes across reload without renaming or filling them', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const png = await createCanvasImage(page, 600, 400, '#16a34a');
  await page.locator('input[type="file"][multiple]').setInputFiles(
    Array.from({ length: 3 }, () => ({
      name: 'image.png',
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await expect(
    page.getByText('Añadiste 3 personajes. Ya tienes 3 de 24.'),
  ).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Acciones de Personaje 2' }).click();
  await page.getByRole('menuitem', { name: 'Quitar de la lámina' }).click();
  await expect(page.getByText('Borrador guardado')).toBeVisible({
    timeout: 10_000,
  });

  await page.reload();
  await expect(page.getByText('Recuperamos tu borrador')).toBeVisible();
  await expect(slotItem(page, 1)).toContainText('Personaje 1');
  await expect(slotItem(page, 3)).toContainText('Personaje 3');
  await expect(
    page.getByRole('button', { name: 'Añadir imagen en la posición 2' }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Imágenes extra' })
      .getByRole('heading', { level: 4, name: 'Personaje 2', exact: true }),
  ).toBeVisible();
});
