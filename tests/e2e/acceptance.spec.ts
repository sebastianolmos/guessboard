import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { readDraftTheme } from './themeHelpers';

const UNSUPPORTED_URL_MESSAGE =
  'Copiaste un enlace. Haz clic derecho sobre la imagen y elige «Copiar imagen».';

async function createCanvasImage(
  page: Page,
  width: number,
  height: number,
  index: number,
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ width, height, index }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('Canvas 2D context unavailable.');
      }

      const hue = Math.round((index * 360) / 25);
      context.fillStyle = `hsl(${hue} 62% 42%)`;
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#ffffff';
      context.font = 'bold 150px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1), width / 2, height / 2);
      return canvas.toDataURL('image/png');
    },
    { width, height, index },
  );
  const encoded = dataUrl.split(',')[1];

  if (!encoded) {
    throw new Error('Image data URL was empty.');
  }

  return Buffer.from(encoded, 'base64');
}

async function pastePng(
  page: Page,
  bytes: Buffer,
  fileName = 'image.png',
): Promise<void> {
  await page.evaluate(
    ({ bytes, fileName }) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(bytes)], fileName, { type: 'image/png' }),
      );
      const event = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      });
      document.body.dispatchEvent(event);
    },
    { bytes: Array.from(bytes), fileName },
  );
}

async function importCompleteBoard(page: Page, prefix = 'P') {
  const png = await createCanvasImage(page, 600, 400, 3);
  const names = Array.from(
    { length: 24 },
    (_, index) => `${prefix}${String(index + 1).padStart(2, '0')}`,
  );
  await page.locator('input[type="file"][multiple]').setInputFiles(
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await expect(page.getByText('24 de 24', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  return names;
}

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

async function hasNoHorizontalOverflow(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      document.body.scrollWidth <= window.innerWidth,
  );
}

async function openPrintHelp(page: Page) {
  const details = page.locator('details', { hasText: 'Cómo imprimir' });
  if (!(await details.evaluate((element) => element.hasAttribute('open')))) {
    await details.locator('summary').click();
  }
}

async function downloadPdf(page: Page): Promise<Buffer> {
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

async function saveProject(page: Page, projectName: string): Promise<Buffer> {
  const trigger = page.getByRole('button', { name: 'Proyecto', exact: true });
  await trigger.click();
  await page
    .getByRole('menu', { name: 'Proyecto' })
    .getByRole('menuitem', { name: 'Guardar proyecto' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Guardar proyecto' });
  await dialog.getByLabel('Nombre del proyecto').fill(projectName);
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Guardar proyecto' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`${projectName}.guessboard`);
  const path = await download.path();
  expect(path).not.toBeNull();
  await expect(dialog).toHaveCount(0);
  return readFile(path!);
}

async function reopenProject(page: Page, projectName: string, archive: Buffer) {
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click();
  await page
    .getByRole('menu', { name: 'Proyecto' })
    .getByRole('menuitem', { name: 'Abrir proyecto' })
    .click();
  await page.getByLabel('Elegir archivo de proyecto').setInputFiles({
    name: `${projectName}.guessboard`,
    mimeType: 'application/zip',
    buffer: archive,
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

function parseRgb(cssColor: string): [number, number, number] {
  const match = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);

  if (!match) {
    throw new Error(`Unsupported color: ${cssColor}`);
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(first: string, second: string): number {
  const firstLum = relativeLuminance(parseRgb(first));
  const secondLum = relativeLuminance(parseRgb(second));
  const lighter = Math.max(firstLum, secondLum);
  const darker = Math.min(firstLum, secondLum);
  return (lighter + 0.05) / (darker + 0.05);
}

async function expectVisibleFocus(locator: ReturnType<Page['locator']>) {
  const styles = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const label = element.closest('label');
    const labelStyle = label ? getComputedStyle(label) : null;
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
      labelOutlineStyle: labelStyle?.outlineStyle ?? null,
      labelOutlineWidth: labelStyle
        ? Number.parseFloat(labelStyle.outlineWidth)
        : 0,
      labelOutlineColor: labelStyle?.outlineColor ?? null,
    };
  });
  const visible =
    (styles.outlineStyle !== 'none' && styles.outlineWidth >= 2) ||
    (styles.labelOutlineStyle !== null &&
      styles.labelOutlineStyle !== 'none' &&
      styles.labelOutlineWidth >= 2);
  expect(
    visible,
    `Expected a visible focus ring, got ${JSON.stringify(styles)}`,
  ).toBe(true);
  const color =
    styles.outlineStyle !== 'none'
      ? styles.outlineColor
      : styles.labelOutlineColor;
  if (color) {
    expect(contrastRatio(color, 'rgb(255, 255, 255)')).toBeGreaterThanOrEqual(
      3,
    );
  }
}

async function expectedFilenameLabels(page: Page) {
  const sheet = page.getByTestId('sheet-preview');
  return {
    main0: await sheet
      .locator(
        '[data-role="label-text"][data-shape="main"][data-cell-index="0"]',
      )
      .textContent(),
    main1: await sheet
      .locator(
        '[data-role="label-text"][data-shape="main"][data-cell-index="1"]',
      )
      .textContent(),
    secret1: await sheet
      .locator(
        '[data-role="label-text"][data-shape="secret"][data-main-position="1"]',
      )
      .textContent(),
    secret2: await sheet
      .locator(
        '[data-role="label-text"][data-shape="secret"][data-main-position="2"]',
      )
      .textContent(),
  };
}

test('completes the integrated acceptance journey from pastes through retry at 1366 × 768', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  page.on('request', (request) => {
    requests.push(request.url());
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);

  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  for (const label of ['Pegar imagen', 'Elegir imágenes']) {
    const box = await page.getByText(label, { exact: true }).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(768);
  }
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const pngs: Buffer[] = [];
  for (let index = 0; index < 25; index += 1) {
    pngs.push(await createCanvasImage(page, 600, 400, index));
  }

  for (let index = 0; index < 24; index += 1) {
    await pastePng(page, pngs[index]!);
    await expect(
      page.getByRole('progressbar', { name: 'Personajes seleccionados' }),
    ).toHaveAttribute('aria-valuenow', String(index + 1), {
      timeout: 15_000,
    });

    if (index === 0) {
      await expect(
        page.getByText('Añadiste un personaje. Ya tienes 1 de 24.'),
      ).toBeVisible();
    }
  }

  const gridNames = Array.from(
    { length: 24 },
    (_, index) => `Personaje ${index + 1}`,
  );
  await expect(
    page
      .getByRole('list', { name: 'Personajes de la lámina' })
      .getByRole('heading', { level: 4 }),
  ).toHaveText(gridNames);
  await expect(
    page.getByText('Añadiste un personaje. Ya tienes 24 de 24.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Ver mi lámina' }),
  ).toHaveAttribute('data-emphasis', 'primary');

  await page.getByRole('button', { name: 'Ver mi lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  const sheet = page.getByTestId('sheet-preview');
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(sheet).toHaveAttribute('data-theme-revision', '1');
  await expect(page.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled(
    { timeout: 15_000 },
  );
  await page.waitForFunction(() => document.fonts.status === 'loaded');

  const previewBox = await sheet.boundingBox();
  const downloadBox = await page
    .getByRole('button', { name: 'Descargar PDF' })
    .boundingBox();
  const instructionsBox = await page
    .getByText('Cómo imprimir', { exact: true })
    .boundingBox();
  for (const box of [previewBox, downloadBox, instructionsBox]) {
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(768);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    ),
  ).toBe(true);

  const initialPdf = await downloadPdf(page);
  expect((await PDFDocument.load(initialPdf)).getPageCount()).toBe(2);

  await navigation(page).getByRole('button', { name: 'Personajes' }).click();
  await pastePng(page, pngs[24]!);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Imágenes extra (1)' }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page
      .getByRole('list', { name: 'Imágenes extra' })
      .getByRole('heading', { level: 4 }),
  ).toHaveText(['Personaje 25']);
  await expect(
    page
      .getByRole('list', { name: 'Personajes de la lámina' })
      .getByRole('heading', { level: 4 }),
  ).toHaveText(gridNames);

  await page
    .getByRole('article', { name: 'Personaje 1', exact: true })
    .getByRole('button', { name: 'Personaje 1', exact: true })
    .click();
  const inlineInput = page.getByRole('textbox', {
    name: 'Nombre de Personaje 1',
  });
  await expect(inlineInput).toBeFocused();
  await inlineInput.fill('Luna');
  await inlineInput.press('Enter');
  await expect(
    page
      .getByRole('article', { name: 'Luna', exact: true })
      .getByRole('heading', { level: 4, name: 'Luna' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Abrir Luna en Editar' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('Luna');
  const zoom = page.getByLabel('Zoom');
  await zoom.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(zoom).toHaveValue('1.2');
  const cropArea = page.getByRole('group', {
    name: /Área de encuadre de Luna/,
  });
  await cropArea.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('1,2×', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Ver mi lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  const mainCell0 = sheet.locator(
    '[data-cell-kind="main"][data-cell-index="0"]',
  );
  const mainCell1 = sheet.locator(
    '[data-cell-kind="main"][data-cell-index="1"]',
  );
  const lunaId = await mainCell0.getAttribute('data-character-id');
  const secondId = await mainCell1.getAttribute('data-character-id');
  await mainCell0.click();
  await mainCell1.click();
  await expect(mainCell0).toHaveAttribute('data-character-id', secondId!);
  await expect(mainCell1).toHaveAttribute('data-character-id', lunaId!);
  expect(await expectedFilenameLabels(page)).toEqual({
    main0: 'Personaje 2',
    main1: 'Luna',
    secret1: 'Personaje 2',
    secret2: 'Luna',
  });
  await page.getByRole('button', { name: 'Rojo' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  expect(await expectedFilenameLabels(page)).toEqual({
    main0: 'Personaje 2',
    main1: 'Luna',
    secret1: 'Personaje 2',
    secret2: 'Luna',
  });

  await navigation(page).getByRole('button', { name: 'Personajes' }).click();
  await page
    .getByRole('article', { name: 'Personaje 2', exact: true })
    .getByRole('button', { name: 'Personaje 2', exact: true })
    .click();
  const personTwoInput = page.getByRole('textbox', {
    name: 'Nombre de Personaje 2',
  });
  await personTwoInput.fill('Alejandra Maximiliana de la Fuente');
  await personTwoInput.press('Enter');
  await expect(
    page.getByText('El nombre es muy largo. Prueba uno más corto.'),
  ).toBeVisible();

  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeDisabled();
  await expect(
    page.getByText(/^Hay 1 personaje con etiquetas que no se pueden imprimir/),
  ).toBeVisible();
  await expect(sheet.locator('[data-role="blocker-text"]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Corregir nombres' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeVisible();
  const fullNameInput = page.getByLabel('Nombre completo');
  await expect(fullNameInput).toBeFocused();
  await expect(fullNameInput).toHaveValue('Alejandra Maximiliana de la Fuente');
  await expect(fullNameInput).toHaveAttribute('aria-invalid', 'true');
  await fullNameInput.fill('Sol');
  await page.getByRole('button', { name: 'Volver a mi lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeEnabled();
  expect(await expectedFilenameLabels(page)).toEqual({
    main0: 'Sol',
    main1: 'Luna',
    secret1: 'Sol',
    secret2: 'Luna',
  });

  await page.getByLabel('Título de la lámina').fill('Mi colección');
  await page
    .getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' })
    .uncheck();
  await expect(page.getByText('Borrador guardado')).toBeVisible({
    timeout: 10_000,
  });
  await expect
    .poll(() => readDraftTheme(page))
    .toEqual({
      id: 'mystery',
      revision: 1,
    });

  const themeTrigger = page.getByRole('button', { name: 'Cambiar tema' });
  await themeTrigger.click();
  await expect(page.getByRole('radio', { name: 'Misterio' })).toBeFocused();
  await page.getByRole('radio', { name: 'Exploradores' }).check();
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await expect
    .poll(() => readDraftTheme(page))
    .toEqual({
      id: 'mystery',
      revision: 1,
    });
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(themeTrigger).toBeFocused();
  await expect(sheet).toHaveAttribute('data-theme', 'mystery');
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Mi colección',
  );
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();

  await themeTrigger.click();
  await page.getByRole('radio', { name: 'Exploradores' }).check();
  await page.getByRole('button', { name: 'Usar tema' }).click();
  await expect(themeTrigger).toBeFocused();
  await expect(page.getByText('Tema aplicado a las dos láminas')).toBeVisible();
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await page.getByRole('button', { name: 'Azul' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'blue');
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await page.getByRole('button', { name: 'Rojo' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');

  await openPrintHelp(page);
  await page.getByRole('checkbox', { name: 'Incluir marcas de corte' }).check();

  const projectName = 'GB-10 sintetico';
  const archive = await saveProject(page, projectName);
  await expect(
    page.getByText(`Proyecto guardado como «${projectName}.guessboard».`),
  ).toBeVisible();
  const zip = await JSZip.loadAsync(archive);
  const manifest = JSON.parse(
    await zip.file('manifest.json')!.async('string'),
  ) as {
    version: number;
    theme: { id: string; revision: number };
    name: string;
    images: Record<string, unknown>;
    characters: Record<
      string,
      { id: string; name: string; imageId: string; zoom: number }
    >;
    slots: (string | null)[];
    activeView: string;
    visibleSide: string;
    includeCutMarks: boolean;
    includeTitleBar: boolean;
    colorGridLines: boolean;
    sheetTitle: string;
  };
  expect(manifest.version).toBe(2);
  expect(manifest.theme).toEqual({ id: 'explorers', revision: 1 });
  expect(manifest.name).toBe(projectName);
  expect(Object.keys(manifest.images)).toHaveLength(25);
  expect(Object.keys(manifest.characters)).toHaveLength(25);
  const luna = Object.values(manifest.characters).find(
    (character) => character.name === 'Luna',
  );
  const sol = Object.values(manifest.characters).find(
    (character) => character.name === 'Sol',
  );
  const extra = Object.values(manifest.characters).find(
    (character) => character.name === 'Personaje 25',
  );
  expect(luna?.zoom).toBe(1.2);
  expect(sol).toBeDefined();
  expect(extra).toBeDefined();
  expect(manifest.slots[0]).toBe(sol!.id);
  expect(manifest.slots[1]).toBe(luna!.id);
  expect(manifest.slots).not.toContain(extra!.id);
  expect(manifest.activeView).toBe('sheet');
  expect(manifest.visibleSide).toBe('red');
  expect(manifest.includeCutMarks).toBe(true);
  expect(manifest.includeTitleBar).toBe(true);
  expect(manifest.colorGridLines).toBe(false);
  expect(manifest.sheetTitle).toBe('Mi colección');

  await page.reload();
  await expect(page.getByText('Recuperamos tu borrador')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  const reloadedSheet = page.getByTestId('sheet-preview');
  await expect(reloadedSheet).toHaveAttribute('data-theme', 'explorers');
  await expect(reloadedSheet).toHaveAttribute('data-side', 'red');
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Mi colección',
  );
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await openPrintHelp(page);
  await expect(
    page.getByRole('checkbox', { name: 'Incluir marcas de corte' }),
  ).toBeChecked();
  expect(await expectedFilenameLabels(page)).toEqual({
    main0: 'Sol',
    main1: 'Luna',
    secret1: 'Sol',
    secret2: 'Luna',
  });

  await navigation(page).getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Imágenes extra (1)' }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Imágenes extra' })
      .getByRole('heading', { level: 4 }),
  ).toHaveText(['Personaje 25']);
  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Posición 2: Luna' }).click();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('Luna');
  await expect(page.getByLabel('Zoom')).toHaveValue('1.2');
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  await reopenProject(page, projectName, archive);
  const reopenedSheet = page.getByTestId('sheet-preview');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();
  await expect(reopenedSheet).toHaveAttribute('data-theme', 'explorers');
  await expect(reopenedSheet).toHaveAttribute('data-side', 'red');
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Mi colección',
  );
  await expect(
    page.getByRole('checkbox', { name: 'Colorear líneas de la cuadrícula' }),
  ).not.toBeChecked();
  await openPrintHelp(page);
  await expect(
    page.getByRole('checkbox', { name: 'Incluir marcas de corte' }),
  ).toBeChecked();
  expect(await expectedFilenameLabels(page)).toEqual({
    main0: 'Sol',
    main1: 'Luna',
    secret1: 'Sol',
    secret2: 'Luna',
  });

  await page.evaluate(() => {
    const canvasPrototype = HTMLCanvasElement.prototype;
    const original = canvasPrototype.toBlob;
    (
      canvasPrototype as HTMLCanvasElement & {
        __gb10OriginalToBlob?: typeof original;
      }
    ).__gb10OriginalToBlob = original;
    canvasPrototype.toBlob = function failToBlob(callback: BlobCallback) {
      callback(null);
    };
  });
  await page.getByRole('button', { name: 'Descargar PDF' }).click();
  await expect(
    page.getByText('No se pudo generar el PDF. Tus cambios siguen intactos.'),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeEnabled();
  await expect(page.getByLabel('Título de la lámina')).toHaveValue(
    'Mi colección',
  );
  await expect(reopenedSheet).toHaveAttribute('data-theme', 'explorers');
  await page.evaluate(() => {
    const canvasPrototype = HTMLCanvasElement.prototype as HTMLCanvasElement & {
      __gb10OriginalToBlob?: typeof HTMLCanvasElement.prototype.toBlob;
    };
    if (canvasPrototype.__gb10OriginalToBlob) {
      canvasPrototype.toBlob = canvasPrototype.__gb10OriginalToBlob;
    }
  });
  const retryPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  const retryDownload = await retryPromise;
  const retryPath = await retryDownload.path();
  expect(retryPath).not.toBeNull();
  const retryPdf = await PDFDocument.load(await readFile(retryPath!));
  expect(retryPdf.getPageCount()).toBe(2);
  await expect(
    page.getByRole('button', { name: 'Descargar de nuevo' }),
  ).toBeEnabled();
  await expect(page.getByText('¡Tu PDF está listo!')).toBeVisible();

  const origin = new URL(page.url()).origin;
  for (const url of requests) {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      expect(new URL(url).origin).toBe(origin);
    }
  }
  expect(errors).toEqual([]);
});

test('fits approved viewports, keeps controls reachable, resolves contrast and respects motion and privacy', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  page.on('request', (request) => {
    requests.push(request.url());
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');

  const activeNav = page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Personajes' });
  const activeNavStyle = await activeNav.evaluate((element) => {
    const style = getComputedStyle(element);
    return { border: style.borderTopColor, background: style.backgroundColor };
  });
  expect(
    contrastRatio(activeNavStyle.border, 'rgb(255, 255, 255)'),
  ).toBeGreaterThanOrEqual(3);

  const nextSlot = page.getByRole('button', {
    name: 'Añadir imagen en la posición 1',
  });
  const nextSlotStyle = await nextSlot.evaluate((element) => {
    const style = getComputedStyle(element);
    return { border: style.borderTopColor, background: style.backgroundColor };
  });
  expect(
    contrastRatio(nextSlotStyle.border, nextSlotStyle.background),
  ).toBeGreaterThanOrEqual(3);

  await importCompleteBoard(page);
  const slotGrid = page.getByRole('list', {
    name: 'Personajes de la lámina',
  });
  const gridBox = await slotGrid.boundingBox();
  expect(gridBox).not.toBeNull();
  expect(gridBox!.y + gridBox!.height).toBeLessThanOrEqual(768);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const primaryButtonStyle = await page
    .getByRole('button', { name: 'Ver mi lámina' })
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return { color: style.color, background: style.backgroundColor };
    });
  expect(
    contrastRatio(primaryButtonStyle.color, primaryButtonStyle.background),
  ).toBeGreaterThanOrEqual(4.5);

  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(page.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled(
    { timeout: 15_000 },
  );
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  const sheet = page.getByTestId('sheet-preview');
  for (const locator of [
    sheet,
    page.getByRole('button', { name: 'Descargar PDF' }),
    page.getByText('Cómo imprimir', { exact: true }),
    page.getByText('Selecciona dos personajes para intercambiarlos.'),
  ]) {
    const box = await locator.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(768);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    ),
  ).toBe(true);

  await expect(page.locator('[data-role="title-text"]')).toHaveCount(1);
  await page
    .getByLabel('Título de la lámina')
    .fill('Una lámina con un título demasiado largo para la barra vertical');
  await expect(page.getByLabel('Título de la lámina')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeDisabled();
  await page
    .getByRole('checkbox', { name: 'Mostrar barra de título' })
    .uncheck();
  await expect(page.getByLabel('Título de la lámina')).toHaveAttribute(
    'aria-invalid',
    'false',
  );
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeEnabled();
  await expect(page.locator('[data-role="title-text"]')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Mostrar barra de título' }).check();
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeDisabled();
  await page.getByLabel('Título de la lámina').fill('Mi colección');
  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeEnabled();

  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 683, height: 384 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, 0));

    for (const view of [
      { id: 'Personajes', controls: ['Pegar imagen'] },
      { id: 'Editar', controls: ['Nombre completo', 'Acercar'] },
      {
        id: 'Lámina',
        controls: ['Cambiar tema', 'Descargar PDF'],
      },
    ]) {
      await navigation(page).getByRole('button', { name: view.id }).click();
      await expect(
        page.getByRole('heading', { level: 2 }).first(),
      ).toBeVisible();
      expect(
        await hasNoHorizontalOverflow(page),
        `${view.id} at ${viewport.width}×${viewport.height}`,
      ).toBe(true);

      for (const control of view.controls) {
        const locator =
          control === 'Nombre completo'
            ? page.getByLabel(control)
            : control === 'Acercar'
              ? page.getByRole('button', { name: control })
              : control === 'Pegar imagen'
                ? page.getByRole('button', { name: control })
                : page.getByRole('button', { name: control });
        await expect(locator).toBeVisible();
        const box = await locator.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(-0.5);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
      }

      if (view.id === 'Lámina') {
        if (viewport.width === 390) {
          await page.evaluate(() => window.scrollTo(0, 0));
        }
        const trigger = page.getByRole('button', { name: 'Cambiar tema' });
        await trigger.scrollIntoViewIfNeeded();
        await trigger.click();
        await expect(
          page.getByRole('radiogroup', { name: 'Elige un tema' }),
        ).toBeVisible();
        await expect(page.getByRole('radio')).toHaveCount(6);
        const panel = page.locator('aside[aria-label="Elige un tema"]');
        const panelPosition = await panel.evaluate(
          (element) => getComputedStyle(element).position,
        );
        if (viewport.width <= 599) {
          expect(panelPosition).toBe('fixed');
        }
        for (const buttonName of ['Cancelar', 'Usar tema']) {
          const button = page.getByRole('button', { name: buttonName });
          await button.scrollIntoViewIfNeeded();
          const box = await button.boundingBox();
          expect(box).not.toBeNull();
          expect(box!.x).toBeGreaterThanOrEqual(-0.5);
          expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
          expect(box!.y).toBeGreaterThanOrEqual(-0.5);
          expect(box!.y + box!.height).toBeLessThanOrEqual(
            viewport.height + 0.5,
          );
        }
        const apply = page.getByRole('button', { name: 'Usar tema' });
        const applyLines = await apply.evaluate((element) => {
          const rects: number[] = [];
          const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT,
          );
          let node = walker.nextNode();
          while (node) {
            if (node.textContent?.trim()) {
              const range = document.createRange();
              range.selectNodeContents(node);
              for (const rect of Array.from(range.getClientRects())) {
                rects.push(Math.round(rect.top));
              }
            }
            node = walker.nextNode();
          }
          return new Set(rects).size;
        });
        expect(applyLines).toBe(1);
        const box = await apply.boundingBox();
        expect(box!.height).toBeLessThanOrEqual(52);
        await page.getByRole('button', { name: 'Cancelar' }).click();
        await expect(trigger).toBeFocused();
      }
    }
  }

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Proyecto' });
  await expect(menu).toBeVisible();
  const menuAnimation = await menu.evaluate(
    (element) => getComputedStyle(element).animationName,
  );
  expect(menuAnimation).toBe('none');
  const transitionDurations = await page
    .getByRole('menuitem', { name: 'Guardar proyecto' })
    .evaluate((element) =>
      getComputedStyle(element)
        .transitionDuration.split(',')
        .map((value) => Number.parseFloat(value)),
    );
  for (const duration of transitionDurations) {
    expect(duration).toBeLessThanOrEqual(0.001);
  }
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Proyecto', exact: true }),
  ).toBeFocused();

  await navigation(page).getByRole('button', { name: 'Personajes' }).click();
  const requestCountBeforeUrl = requests.length;
  await page.evaluate((message) => {
    const transfer = new DataTransfer();
    transfer.setData('text/uri-list', message);
    transfer.setData('text/plain', message);
    document.body.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      }),
    );
  }, 'https://example.com/imagen-privada.png');
  await expect(page.getByText(UNSUPPORTED_URL_MESSAGE)).toBeVisible();
  await page.waitForTimeout(200);
  expect(
    requests
      .slice(requestCountBeforeUrl)
      .some((url) => url.includes('example.com')),
  ).toBe(false);

  const origin = new URL(page.url()).origin;
  for (const url of requests) {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      expect(new URL(url).origin).toBe(origin);
    }
  }
  expect(errors).toEqual([]);
});

test('completes the sheet flow with keyboard alone and visible focus', async ({
  page,
}) => {
  test.setTimeout(240_000);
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
  const png = await createCanvasImage(page, 600, 400, 7);
  const files = Array.from({ length: 24 }, (_, index) => ({
    name: `P${String(index + 1).padStart(2, '0')}.png`,
    mimeType: 'image/png',
    buffer: png,
  }));

  async function tabUntil(
    predicate: () => Promise<boolean>,
    maximumTabs: number,
    description: string,
  ): Promise<void> {
    for (let attempt = 0; attempt < maximumTabs; attempt += 1) {
      await page.keyboard.press('Tab');
      if (await predicate()) {
        return;
      }
    }
    throw new Error(`Could not reach ${description} with Tab.`);
  }

  const fileInput = page.getByLabel('Elegir imágenes');
  await tabUntil(
    () => fileInput.evaluate((element) => element === document.activeElement),
    10,
    'the file choice',
  );
  await expectVisibleFocus(fileInput);
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Enter'),
  ]);
  await fileChooser.setFiles(files);
  await expect(page.getByText('24 de 24', { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  const goToSheet = page.getByRole('button', { name: 'Ver mi lámina' });
  await tabUntil(
    () => goToSheet.evaluate((element) => element === document.activeElement),
    6,
    'Ver mi lámina',
  );
  await expectVisibleFocus(goToSheet);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  await expectVisibleFocus(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  );

  const sheet = page.getByTestId('sheet-preview');
  const mainCell0 = sheet.locator(
    '[data-cell-kind="main"][data-cell-index="0"]',
  );
  const mainCell1 = sheet.locator(
    '[data-cell-kind="main"][data-cell-index="1"]',
  );
  await tabUntil(
    () => mainCell0.evaluate((element) => element === document.activeElement),
    10,
    'the first main cell',
  );
  await expectVisibleFocus(mainCell0);
  await page.keyboard.press('Enter');
  await expect(mainCell0).toHaveAttribute('data-swap-source', 'true');
  await page.keyboard.press('Tab');
  await expect(mainCell1).toBeFocused();
  await page.keyboard.press('Space');
  await expect(mainCell0).toContainText('P02');
  await expect(mainCell1).toContainText('P01');
  expect(await expectedFilenameLabels(page)).toEqual({
    main0: 'P02',
    main1: 'P01',
    secret1: 'P02',
    secret2: 'P01',
  });

  const themeTrigger = page.getByRole('button', { name: 'Cambiar tema' });
  await tabUntil(
    () =>
      themeTrigger.evaluate((element) => element === document.activeElement),
    40,
    'Cambiar tema',
  );
  await expectVisibleFocus(themeTrigger);
  await page.keyboard.press('Enter');
  const misterio = page.getByRole('radio', { name: 'Misterio' });
  await expect(misterio).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const exploradores = page.getByRole('radio', { name: 'Exploradores' });
  await expect(exploradores).toBeChecked();
  await expect(exploradores).toBeFocused();
  const applyTheme = page.getByRole('button', { name: 'Usar tema' });
  await tabUntil(
    () => applyTheme.evaluate((element) => element === document.activeElement),
    4,
    'Usar tema',
  );
  await expectVisibleFocus(applyTheme);
  await page.keyboard.press('Enter');
  await expect(themeTrigger).toBeFocused();
  await expect(sheet).toHaveAttribute('data-theme', 'explorers');
  await expect(page.getByText('Tema aplicado a las dos láminas')).toBeVisible();

  const downloadButton = page.getByRole('button', { name: 'Descargar PDF' });
  await tabUntil(
    () =>
      downloadButton.evaluate((element) => element === document.activeElement),
    10,
    'Descargar PDF',
  );
  await expectVisibleFocus(downloadButton);
  const downloadPromise = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('guessboard-lamina.pdf');
  await expect(
    page.getByRole('button', { name: 'Descargar de nuevo' }),
  ).toBeEnabled();
  expect(errors).toEqual([]);
});

test.describe('touch acceptance route', () => {
  test.use({ hasTouch: true });

  test('uses tap alternatives for renaming, framing, swapping, theme and download at 390 × 844', async ({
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

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const png = await createCanvasImage(page, 600, 400, 11);
    await page.locator('input[type="file"][multiple]').setInputFiles(
      Array.from({ length: 24 }, () => ({
        name: `image.png`,
        mimeType: 'image/png',
        buffer: png,
      })),
    );
    await expect(page.getByText('24 de 24', { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    const firstName = page
      .getByRole('article', { name: 'Personaje 1', exact: true })
      .getByRole('button', { name: 'Personaje 1', exact: true });
    await firstName.scrollIntoViewIfNeeded();
    await firstName.tap();
    const inlineInput = page.getByRole('textbox', {
      name: 'Nombre de Personaje 1',
    });
    await inlineInput.fill('Luna');
    await page.getByRole('button', { name: 'Guardar nombre' }).tap();
    await expect(
      page
        .getByRole('article', { name: 'Luna', exact: true })
        .getByRole('heading', { level: 4, name: 'Luna' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Abrir Luna en Editar' }).tap();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Editar' }),
    ).toBeVisible();
    const zoomIn = page.getByRole('button', { name: 'Acercar' });
    await zoomIn.scrollIntoViewIfNeeded();
    await zoomIn.tap();
    await zoomIn.tap();
    await expect(page.getByLabel('Zoom')).toHaveValue('1.2');
    await page.getByRole('button', { name: 'Ver mi lámina' }).tap();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Lámina' }),
    ).toBeVisible();

    const sheet = page.getByTestId('sheet-preview');
    const mainCell0 = sheet.locator(
      '[data-cell-kind="main"][data-cell-index="0"]',
    );
    const mainCell1 = sheet.locator(
      '[data-cell-kind="main"][data-cell-index="1"]',
    );
    await mainCell0.scrollIntoViewIfNeeded();
    const firstId = await mainCell0.getAttribute('data-character-id');
    const secondId = await mainCell1.getAttribute('data-character-id');
    await mainCell0.tap();
    await mainCell1.tap();
    await expect(mainCell0).toHaveAttribute('data-character-id', secondId!);
    await expect(mainCell1).toHaveAttribute('data-character-id', firstId!);
    expect(await expectedFilenameLabels(page)).toEqual({
      main0: 'Personaje 2',
      main1: 'Luna',
      secret1: 'Personaje 2',
      secret2: 'Luna',
    });

    await page.getByRole('button', { name: 'Rojo' }).tap();
    await expect(sheet).toHaveAttribute('data-side', 'red');
    const themeTrigger = page.getByRole('button', { name: 'Cambiar tema' });
    await themeTrigger.scrollIntoViewIfNeeded();
    await themeTrigger.tap();
    await expect(
      page.locator('aside[aria-label="Elige un tema"]'),
    ).toBeVisible();
    expect(
      await page
        .locator('aside[aria-label="Elige un tema"]')
        .evaluate((element) => getComputedStyle(element).position),
    ).toBe('fixed');
    await page.locator('[data-theme-choice="stickers"]').tap();
    await expect(page.getByRole('radio', { name: 'Stickers' })).toBeChecked();
    await expect(sheet).toHaveAttribute('data-theme', 'stickers');
    const applyButton = page.getByRole('button', { name: 'Usar tema' });
    await expect(applyButton).toBeVisible();
    await applyButton.tap();
    await expect(themeTrigger).toBeFocused();
    await expect(sheet).toHaveAttribute('data-theme', 'stickers');
    await expect(sheet).toHaveAttribute('data-side', 'red');

    const downloadPromise = page.waitForEvent('download');
    const downloadButton = page.getByRole('button', { name: 'Descargar PDF' });
    await downloadButton.scrollIntoViewIfNeeded();
    await expect(downloadButton).toBeEnabled();
    await downloadButton.tap();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).not.toBeNull();
    const pdf = await PDFDocument.load(await readFile(path!));
    expect(pdf.getPageCount()).toBe(2);
    expect(await hasNoHorizontalOverflow(page)).toBe(true);
    expect(errors).toEqual([]);
  });
});
