import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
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

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

async function openPrintHelp(page: Page) {
  const details = page.locator('details', { hasText: 'Cómo imprimir' });
  if (!(await details.evaluate((element) => element.hasAttribute('open')))) {
    await details.locator('summary').click();
  }
}

async function downloadSheetPdf(page: Page): Promise<Uint8Array> {
  const button = page.getByRole('button', {
    name: /^(Descargar PDF|Descargar de nuevo)$/,
  });
  await expect(button).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await button.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('guessboard-lamina.pdf');
  const path = await download.path();
  expect(path).not.toBeNull();
  return new Uint8Array(await readFile(path!));
}

async function makeArchive(
  files: Record<string, string | Uint8Array>,
): Promise<Buffer> {
  const zip = new JSZip();

  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }

  return zip.generateAsync({ type: 'nodebuffer' });
}

test('saves and reopens a named local project with all session state and draft safety net', async ({
  page,
}) => {
  test.setTimeout(180_000);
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
    { length: 25 },
    (_, index) => `P${String(index + 1).padStart(2, '0')}`,
  );
  const green = await createCanvasImage(page, 600, 400, '#16a34a');
  const blue = await createCanvasImage(page, 600, 400, '#2563eb');
  await page.locator('input[type="file"][multiple]').setInputFiles(
    names.map((name, index) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: index % 2 === 0 ? green : blue,
    })),
  );
  await expect(
    page.getByText('Añadiste 25 personajes. Ya tienes 24 de 24.'),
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
  await page.getByLabel('Título de la lámina').fill('Animales de José');
  await page
    .getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' })
    .uncheck();
  await openPrintHelp(page);
  await page.getByRole('checkbox', { name: 'Incluir marcas de corte' }).check();

  const pdfBefore = await downloadSheetPdf(page);
  expect((await PDFDocument.load(pdfBefore)).getPageCount()).toBe(2);

  const projectTrigger = page.getByRole('button', {
    name: 'Proyecto',
    exact: true,
  });
  await projectTrigger.click();
  const projectMenu = page.getByRole('menu', { name: 'Proyecto' });
  await expect(
    projectMenu.getByRole('menuitem', { name: 'Nueva lámina' }),
  ).toBeVisible();
  await expect(
    projectMenu.getByRole('menuitem', { name: 'Abrir proyecto' }),
  ).toBeVisible();
  await expect(
    projectMenu.getByRole('menuitem', { name: 'Ayuda' }),
  ).toBeVisible();
  await projectMenu.getByRole('menuitem', { name: 'Guardar proyecto' }).click();
  const saveDialog = page.getByRole('dialog', { name: 'Guardar proyecto' });
  const projectNameInput = saveDialog.getByLabel('Nombre del proyecto');
  await expect(projectNameInput).toHaveValue('guessboard');
  await projectNameInput.fill('Animales de José');
  const downloadPromise = page.waitForEvent('download');
  await saveDialog.getByRole('button', { name: 'Guardar proyecto' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('Animales de José.guessboard');
  await expect(
    page.getByText('Proyecto guardado como «Animales de José.guessboard».'),
  ).toBeVisible();
  await expect(saveDialog).toHaveCount(0);
  await expect(projectTrigger).toBeFocused();
  const archivePath = await download.path();
  expect(archivePath).not.toBeNull();
  const archiveBytes = await readFile(archivePath!);

  const zip = await JSZip.loadAsync(archiveBytes);
  const manifestText = await zip.file('manifest.json')!.async('string');
  const manifest = JSON.parse(manifestText) as {
    format: string;
    version: number;
    name: string;
    savedAt: number;
    template: { id: string; revision: number };
    theme: { id: string; revision: number };
    images: Record<string, { fileName: string }>;
    characters: Record<
      string,
      { id: string; name: string; imageId: string; zoom: number }
    >;
    slots: (string | null)[];
    activeView: string;
    activeCharacterId: string | null;
    visibleSide: string;
    includeCutMarks: boolean;
    includeTitleBar: boolean;
    colorGridLines: boolean;
    sheetTitle: string;
  };
  expect(manifest.format).toBe('guessboard-project');
  expect(manifest.version).toBe(2);
  expect(manifest.theme).toEqual({ id: 'mystery', revision: 1 });
  expect(manifest.name).toBe('Animales de José');
  expect(Object.keys(manifest.images)).toHaveLength(25);
  expect(Object.keys(manifest.characters)).toHaveLength(25);
  expect(
    Object.keys(zip.files).filter((path) => path.startsWith('images/')),
  ).toHaveLength(25);
  const unselectedCharacter = Object.values(manifest.characters).find(
    (character) => character.name === 'P25',
  );
  expect(unselectedCharacter).toBeDefined();
  expect(manifest.slots).not.toContain(unselectedCharacter!.id);
  expect(manifest.slots[0]).not.toBeNull();
  expect(manifest.slots[1]).not.toBeNull();
  expect(manifest.slots.filter((slot) => slot !== null)).toHaveLength(24);
  const jose = Object.values(manifest.characters).find(
    (character) => character.name === 'José Peña',
  );
  expect(jose).toBeDefined();
  expect(jose!.zoom).toBe(1.2);
  expect(manifest.activeView).toBe('sheet');
  expect(manifest.activeCharacterId).toBe(jose!.id);
  expect(manifest.visibleSide).toBe('red');
  expect(manifest.includeCutMarks).toBe(true);
  expect(manifest.includeTitleBar).toBe(true);
  expect(manifest.colorGridLines).toBe(false);
  expect(manifest.sheetTitle).toBe('Animales de José');

  await page.getByLabel('Título de la lámina').fill('Temporal');

  const projectInput = page.getByLabel('Elegir archivo de proyecto');
  const projectFile = {
    name: 'Animales de José.guessboard',
    mimeType: 'application/zip',
    buffer: archiveBytes,
  };
  await projectInput.setInputFiles(projectFile);
  const confirmDialog = page.getByRole('alertdialog', {
    name: 'Confirmar apertura de proyecto',
  });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText('Animales de José.guessboard');
  await expect(
    confirmDialog.getByRole('button', { name: 'Cancelar' }),
  ).toBeFocused();
  await confirmDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(
    page.getByText(
      'Apertura de proyecto cancelada. La sesión actual no ha cambiado.',
    ),
  ).toBeVisible();
  await expect(projectTrigger).toBeFocused();
  await expect(page.getByLabel('Título de la lámina')).toHaveValue('Temporal');

  await projectInput.setInputFiles(projectFile);
  await page.getByRole('button', { name: 'Abrir y reemplazar' }).click();
  await expect(
    page.getByText('Proyecto «Animales de José» abierto.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  await projectTrigger.click();
  await page
    .getByRole('menu', { name: 'Proyecto' })
    .getByRole('menuitem', { name: 'Guardar proyecto' })
    .click();
  const reopenedSaveDialog = page.getByRole('dialog', {
    name: 'Guardar proyecto',
  });
  await expect(
    reopenedSaveDialog.getByLabel('Nombre del proyecto'),
  ).toHaveValue('Animales de José');
  await reopenedSaveDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(projectTrigger).toBeFocused();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Animales de José',
  );
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(
    page.getByText('24 de 24 personajes seleccionados'),
  ).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await openPrintHelp(page);
  await expect(
    page.getByRole('checkbox', { name: 'Incluir marcas de corte' }),
  ).toBeChecked();
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(sheet.locator('[data-role="title-text"]')).toHaveText(
    'Animales de José',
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

  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Posición 2: José Peña' }).click();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('José Peña');
  await expect(page.getByLabel('Zoom')).toHaveValue('1.2');

  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  const pdfAfter = await downloadSheetPdf(page);
  expect((await PDFDocument.load(pdfAfter)).getPageCount()).toBe(2);

  await expect(page.getByText('Borrador guardado')).toBeVisible({
    timeout: 10_000,
  });

  await page.reload();
  await expect(page.getByText('Recuperamos tu borrador')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Animales de José',
  );
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await openPrintHelp(page);
  await expect(
    page.getByRole('checkbox', { name: 'Incluir marcas de corte' }),
  ).toBeChecked();
  await expect(
    sheet.locator(
      '[data-role="label-text"][data-shape="main"][data-cell-index="1"]',
    ),
  ).toHaveText('José Peña');

  await navigation(page).getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('button', { name: 'Cambiar a P25 en la lámina' }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('opens a version 1 archive as Sin tema and restores a version 2 themed archive into the preview', async ({
  page,
}) => {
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
  const png = await createCanvasImage(page, 600, 400, '#16a34a');
  const slots = Array.from({ length: 24 }, () => null as string | null);
  slots[0] = 'character-1';
  const baseManifest = {
    format: 'guessboard-project',
    name: 'Original',
    savedAt: 1234,
    template: { id: 'guessboard-extra', revision: 1 },
    images: {
      'image-1': {
        id: 'image-1',
        fileName: 'Ana.png',
        format: 'png',
        width: 600,
        height: 400,
        path: 'images/image-1.png',
      },
    },
    characters: {
      'character-1': {
        id: 'character-1',
        imageId: 'image-1',
        name: 'Ana',
        focalPoint: { x: 0.5, y: 0.5 },
        zoom: 1,
      },
    },
    slots,
    activeView: 'sheet',
    activeCharacterId: 'character-1',
    visibleSide: 'blue',
    includeCutMarks: false,
    includeTitleBar: true,
    colorGridLines: true,
    sheetTitle: 'Tema restaurado',
  };
  const legacyArchive = await makeArchive({
    'manifest.json': JSON.stringify({ ...baseManifest, version: 1 }),
    'images/image-1.png': png,
  });
  const themedArchive = await makeArchive({
    'manifest.json': JSON.stringify({
      ...baseManifest,
      name: 'Galaxia',
      version: 2,
      theme: { id: 'galaxy', revision: 1 },
    }),
    'images/image-1.png': png,
  });
  const projectInput = page.getByLabel('Elegir archivo de proyecto');

  await projectInput.setInputFiles({
    name: 'Original.guessboard',
    mimeType: 'application/zip',
    buffer: legacyArchive,
  });
  await expect(page.getByText('Proyecto «Original» abierto.')).toBeVisible({
    timeout: 30_000,
  });
  const sheet = page.getByTestId('sheet-preview');
  await expect(sheet).not.toHaveAttribute('data-theme');
  await expect(sheet.locator('[data-role="title-bar-text"]')).toHaveText(
    'Tema restaurado',
  );

  await projectInput.setInputFiles({
    name: 'Galaxia.guessboard',
    mimeType: 'application/zip',
    buffer: themedArchive,
  });
  const confirmDialog = page.getByRole('alertdialog', {
    name: 'Confirmar apertura de proyecto',
  });
  await confirmDialog
    .getByRole('button', { name: 'Abrir y reemplazar' })
    .click();
  await expect(page.getByText('Proyecto «Galaxia» abierto.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(sheet).toHaveAttribute('data-theme', 'galaxy');
  await expect(sheet).toHaveAttribute('data-theme-revision', '1');
  expect(errors).toEqual([]);
});

test('rejects malformed, incompatible and oversized project files without losing active work', async ({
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
  const png = await createCanvasImage(page, 600, 400, '#16a34a');
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([{ name: 'Ana.png', mimeType: 'image/png', buffer: png }]);
  await expect(
    page.getByText('Añadiste un personaje. Ya tienes 1 de 24.'),
  ).toBeVisible({ timeout: 30_000 });
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await page.getByLabel('Título de la lámina').fill('Trabajo actual');

  const projectTrigger = page.getByRole('button', {
    name: 'Proyecto',
    exact: true,
  });
  await projectTrigger.click();
  await page
    .getByRole('menu', { name: 'Proyecto' })
    .getByRole('menuitem', { name: 'Nueva lámina' })
    .click();
  const newSheetDialog = page.getByRole('alertdialog', {
    name: '¿Empezar una lámina nueva?',
  });
  await expect(newSheetDialog).toBeVisible();
  await expect(
    newSheetDialog.getByRole('button', { name: 'Cancelar' }),
  ).toBeFocused();
  await newSheetDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(projectTrigger).toBeFocused();
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Trabajo actual',
  );
  await expect(page.getByText('1 de 24')).toBeVisible();

  const projectInput = page.getByLabel('Elegir archivo de proyecto');
  const invalidFiles = [
    {
      name: 'roto.guessboard',
      buffer: Buffer.from('not a zip archive'),
      message: /no es un proyecto de GuessBoard válido/i,
    },
    {
      name: 'futuro.guessboard',
      buffer: await makeArchive({
        'manifest.json': JSON.stringify({
          format: 'guessboard-project',
          version: 3,
        }),
      }),
      message: /versión o una plantilla incompatible/i,
    },
    {
      name: 'enorme.guessboard',
      buffer: await makeArchive({
        'manifest.json': 'x'.repeat(1024 * 1024 + 1),
      }),
      message: /supera los límites permitidos/i,
    },
  ];

  for (const invalidFile of invalidFiles) {
    await projectInput.setInputFiles({
      name: invalidFile.name,
      mimeType: 'application/zip',
      buffer: invalidFile.buffer,
    });
    const invalidDialog = page.getByRole('alertdialog', {
      name: 'Confirmar apertura de proyecto',
    });
    await expect(invalidDialog).toBeVisible();
    await invalidDialog
      .getByRole('button', { name: 'Abrir y reemplazar' })
      .click();
    await expect(invalidDialog.getByRole('alert')).toHaveText(
      invalidFile.message,
    );
    await expect(page.getByLabel('Título de la lámina')).toHaveValue(
      'Trabajo actual',
    );
    await expect(page.getByText('1 de 24')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Lámina' }),
    ).toBeVisible();
  }

  await page
    .getByRole('alertdialog', { name: 'Confirmar apertura de proyecto' })
    .getByRole('button', { name: 'Cancelar' })
    .click();
  await expect(projectTrigger).toBeFocused();
  expect(errors).toEqual([]);
});
