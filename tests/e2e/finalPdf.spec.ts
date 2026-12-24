import { readFile } from 'node:fs/promises';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { chooseTheme } from './themeHelpers';

const BLUE_SECRET_FIRST = 21;
const RED_SECRET_FIRST = 4;
const BASE_LINE_COUNT = 3 * 8 * 4 + 2 * (12 * 2 + 13);
const CUT_MARK_COUNT = 8;
const SHEET_CREDIT_URL = 'https://solmos.dev';
const CREDIT_TEXT = `© ${new Date().getFullYear()} · Creado por solmos.dev`;

async function expectCreditLinkAnnotation(
  document: PDFDocument,
  pageIndex: number,
) {
  const annotations = document.getPages()[pageIndex]!.node.Annots();
  expect(annotations?.size()).toBe(1);
  const annotation = annotations!.lookup(0, PDFDict);
  expect(annotation.get(PDFName.of('Subtype'))?.toString()).toBe('/Link');
  const action = annotation.lookup(PDFName.of('A'), PDFDict);
  expect(action.get(PDFName.of('S'))?.toString()).toBe('/URI');
  expect(action.lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(
    SHEET_CREDIT_URL,
  );
}

async function createSolidPng(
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

async function createQuadrantPng(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 800;
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Canvas 2D context unavailable.');
    }

    context.fillStyle = '#dc2626';
    context.fillRect(0, 0, 600, 400);
    context.fillStyle = '#16a34a';
    context.fillRect(600, 0, 600, 400);
    context.fillStyle = '#2563eb';
    context.fillRect(0, 400, 600, 400);
    context.fillStyle = '#eab308';
    context.fillRect(600, 400, 600, 400);
    return canvas.toDataURL('image/png');
  });
  const encoded = dataUrl.split(',')[1];

  if (!encoded) {
    throw new Error('Image data URL was empty.');
  }

  return Buffer.from(encoded, 'base64');
}

function addExifOrientation6(jpeg: Buffer): Buffer {
  const app1 = Buffer.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49,
    0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x12, 0x01, 0x03, 0x00,
    0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);

  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

async function createOrientedJpeg(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 200;
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Canvas 2D context unavailable.');
    }

    context.fillStyle = '#dc2626';
    context.fillRect(0, 0, 200, 200);
    context.fillStyle = '#2563eb';
    context.fillRect(200, 0, 200, 200);
    return canvas.toDataURL('image/jpeg', 0.95);
  });
  const encoded = dataUrl.split(',')[1];

  if (!encoded) {
    throw new Error('Image data URL was empty.');
  }

  return addExifOrientation6(Buffer.from(encoded, 'base64'));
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

async function importFiles(
  page: Page,
  files: readonly {
    name: string;
    mimeType: string;
    buffer: Buffer;
  }[],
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

function makeNames(prefix: string, count = 24): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${String(index + 1).padStart(2, '0')}`,
  );
}

async function fetchSheetDownload(page: Page): Promise<Buffer> {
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

async function extractPageContent(
  document: PDFDocument,
  pageIndex: number,
): Promise<string> {
  const page = document.getPages()[pageIndex]!;
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  let text = '';

  for (const ref of refs) {
    const stream = ref instanceof PDFRef ? document.context.lookup(ref) : ref;
    if (!(stream instanceof PDFRawStream)) {
      throw new Error('Unexpected PDF content stream type.');
    }
    text += new TextDecoder().decode(decodePDFRawStream(stream).decode());
  }

  return text;
}

function decodeHexText(hex: string): string {
  const bytes = hex.match(/.{2}/g)!.map((pair) => Number.parseInt(pair, 16));
  return String.fromCharCode(...bytes);
}

function parsePdfContent(content: string) {
  const blocks: string[][] = [];
  let current: string[] | null = null;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === 'q') {
      current = [];
    } else if (line === 'Q') {
      if (current) {
        blocks.push(current);
      }
      current = null;
    } else if (current && line) {
      current.push(line);
    }
  }

  const texts: string[] = [];
  let lineCount = 0;

  for (const block of blocks) {
    if (block.includes('BT')) {
      const textLine = block.find((line) => line.endsWith(' Tj'));
      if (!textLine) {
        throw new Error('Malformed text block in PDF content.');
      }
      const match = textLine.match(/^<([0-9a-f]+)> Tj$/i);
      if (!match) {
        throw new Error('Unexpected text encoding in PDF content.');
      }
      texts.push(decodeHexText(match[1]!));
      continue;
    }

    if (
      block.some((line) => line.endsWith(' l')) &&
      !block.some((line) => line.endsWith(' cm'))
    ) {
      lineCount += 1;
    }
  }

  return { texts, lineCount };
}

interface EmbeddedImage {
  width: number;
  height: number;
  base64: string;
}

function extractEmbeddedImages(document: PDFDocument): EmbeddedImage[] {
  const images: EmbeddedImage[] = [];

  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) {
      continue;
    }

    const dict = object.dict as PDFDict;

    if (dict.get(PDFName.of('Subtype'))?.toString() !== '/Image') {
      continue;
    }

    const width = dict.lookup(PDFName.of('Width'), PDFNumber).asNumber();
    const height = dict.lookup(PDFName.of('Height'), PDFNumber).asNumber();
    images.push({
      width,
      height,
      base64: Buffer.from(object.contents).toString('base64'),
    });
  }

  return images;
}

const SAMPLE_POINTS: readonly (readonly [number, number])[] = [
  [0.05, 0.05],
  [0.95, 0.05],
  [0.5, 0.5],
  [0.2, 0.25],
  [0.8, 0.25],
  [0.2, 0.8],
  [0.8, 0.8],
  [0.5, 0.2],
  [0.5, 0.8],
];

interface SampledImage {
  width: number;
  height: number;
  samples: number[][];
}

async function sampleEmbeddedImages(
  page: Page,
  images: readonly EmbeddedImage[],
): Promise<SampledImage[]> {
  return page.evaluate(
    async ({ images, points }) => {
      const results: SampledImage[] = [];

      for (const image of images) {
        const binary = atob(image.base64);
        const bytes = new Uint8Array(binary.length);

        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }

        const bitmap = await createImageBitmap(
          new Blob([bytes], { type: 'image/jpeg' }),
        );
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');

        if (!context) {
          throw new Error('Canvas 2D context unavailable.');
        }

        context.drawImage(bitmap, 0, 0);
        const samples = points.map(([x, y]) => {
          const px = Math.min(
            canvas.width - 1,
            Math.max(0, Math.floor(x * canvas.width)),
          );
          const py = Math.min(
            canvas.height - 1,
            Math.max(0, Math.floor(y * canvas.height)),
          );
          const data = context.getImageData(px, py, 1, 1).data;
          return [data[0]!, data[1]!, data[2]!];
        });

        results.push({
          width: bitmap.width,
          height: bitmap.height,
          samples,
        });
        bitmap.close();
        canvas.width = 0;
        canvas.height = 0;
      }

      return results;
    },
    { images: [...images], points: [...SAMPLE_POINTS] },
  );
}

function isRed(color: number[]) {
  return color[0]! > 150 && color[1]! < 130 && color[2]! < 130;
}

function isGreen(color: number[]) {
  return color[1]! > 120 && color[0]! < 120 && color[2]! < 130;
}

function isBlue(color: number[]) {
  return color[2]! > 170 && color[0]! < 130 && color[1]! < 150;
}

function isYellow(color: number[]) {
  return color[0]! > 175 && color[1]! > 140 && color[2]! < 120;
}

function isPurple(color: number[]) {
  return (
    color[0]! > 85 && color[0]! < 175 && color[1]! < 130 && color[2]! > 170
  );
}

function isWhite(color: number[]) {
  return color.slice(0, 3).every((channel) => channel > 230);
}

test('links incomplete work to fixes and disables final export', async ({
  page,
}) => {
  await page.goto('/');
  const png = await createSolidPng(page, 600, 400, '#16a34a');
  await importFiles(page, [
    { name: 'foto.png', mimeType: 'image/png', buffer: png },
  ]);
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', { name: 'Descargar PDF' }),
  ).toBeDisabled();
  await expect(
    page.getByText(/^Faltan 23 personajes por seleccionar/),
  ).toBeVisible();
  await openPrintHelp(page);
  await expect(
    page.getByText(
      /Imprime las dos páginas en A4 horizontal al 100 % \(tamaño real\), sin ajustar a la página\./,
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Añadir personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Tus personajes' }),
  ).toBeVisible();
});

test('downloads the complete blue then red sheet with accents, swaps and optional cut marks', async ({
  page,
}) => {
  test.setTimeout(120_000);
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

  await page.goto('/');
  const png = await createSolidPng(page, 600, 400, '#16a34a');
  const names = makeNames('P');
  await importFiles(
    page,
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Posición 1: P01' }).click();
  await page.getByLabel('Nombre completo').fill('  José Peña  ');
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await chooseTheme(page, 'none');

  const sheet = page.getByTestId('sheet-preview');
  await sheet.locator('[data-cell-kind="main"][data-cell-index="0"]').click();
  await sheet.locator('[data-cell-kind="main"][data-cell-index="1"]').click();
  await page.getByRole('button', { name: 'Rojo' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');

  await openPrintHelp(page);
  const cutMarks = page.getByRole('checkbox', {
    name: 'Incluir marcas de corte',
  });
  await expect(cutMarks).not.toBeChecked();
  const plainBytes = await fetchSheetDownload(page);
  const plainDocument = await PDFDocument.load(plainBytes);
  expect(plainDocument.getPageCount()).toBe(2);
  expect(plainDocument.getTitle()).toBe('GuessBoard sheet');
  for (const pageIndex of [0, 1]) {
    const pageSize = plainDocument.getPages()[pageIndex]!.getSize();
    expect(pageSize.width).toBeCloseTo((297 * 72) / 25.4, 2);
    expect(pageSize.height).toBeCloseTo((210 * 72) / 25.4, 2);
    const parsed = parsePdfContent(
      await extractPageContent(plainDocument, pageIndex),
    );
    expect(parsed.texts).toHaveLength(50);
    expect(parsed.texts[48]).toBe('GuessBoard');
    expect(parsed.texts[49]).toBe(CREDIT_TEXT);
    expect(parsed.lineCount).toBe(BASE_LINE_COUNT);
    await expectCreditLinkAnnotation(plainDocument, pageIndex);
    expect(parsed.texts[0]).toBe('P02');
    expect(parsed.texts[1]).toBe('José Peña');
    expect(parsed.texts[2]).toBe('P03');
    expect(parsed.texts[24]).toBe(
      pageIndex === 0
        ? `P${String(BLUE_SECRET_FIRST).padStart(2, '0')}`
        : `P${String(RED_SECRET_FIRST).padStart(2, '0')}`,
    );
    expect(parsed.texts.filter((text) => text === 'José Peña')).toHaveLength(2);
  }
  const plainImages = extractEmbeddedImages(plainDocument);
  expect(plainImages).toHaveLength(48);
  expect(
    plainImages.filter((image) => image.width === 301 && image.height === 274),
  ).toHaveLength(24);
  expect(
    plainImages.filter((image) => image.width === 244 && image.height === 239),
  ).toHaveLength(24);
  expect(plainImages.some((image) => image.width <= 1)).toBe(false);
  await expect(page.getByText(/^¡Tu PDF está listo!$/)).toBeVisible();
  await expect(sheet).toHaveAttribute('data-side', 'red');

  await cutMarks.check();
  const markedBytes = await fetchSheetDownload(page);
  const markedDocument = await PDFDocument.load(markedBytes);
  for (const pageIndex of [0, 1]) {
    const parsed = parsePdfContent(
      await extractPageContent(markedDocument, pageIndex),
    );
    expect(parsed.lineCount).toBe(BASE_LINE_COUNT + CUT_MARK_COUNT);
  }

  const origin = new URL(page.url()).origin;
  for (const url of requests) {
    expect(new URL(url).origin).toBe(origin);
  }
  expect(requests.some((url) => url.includes('/theme-samples/'))).toBe(true);
  expect(requests.some((url) => /\/fonts\/[^/]+\.ttf$/.test(url))).toBe(false);
  expect(errors).toEqual([]);
});

test('renders orientation, image detail, low resolution and zoom-out white margins in embedded PDF images', async ({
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
  const plainNames = makeNames('plano', 21);
  const plainPng = await createSolidPng(page, 600, 400, '#64748b');
  const orientedJpeg = await createOrientedJpeg(page);
  const detailPng = await createQuadrantPng(page);
  const zoomOutPng = await createSolidPng(page, 600, 400, '#7c3aed');
  const files = [
    ...plainNames.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: plainPng,
    })),
    { name: 'orientada.jpg', mimeType: 'image/jpeg', buffer: orientedJpeg },
    { name: 'detalle.png', mimeType: 'image/png', buffer: detailPng },
    { name: 'fondo.png', mimeType: 'image/png', buffer: zoomOutPng },
  ];
  await importFiles(page, files);
  await navigation(page).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: /Posición \d+: fondo$/ }).click();
  const slider = page.getByLabel('Zoom');
  await slider.focus();
  await page.keyboard.press('Home');
  await expect(slider).toHaveValue('0.2');
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const bytes = await fetchSheetDownload(page);
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(2);
  const embedded = extractEmbeddedImages(document);
  expect(embedded).toHaveLength(48);
  expect(
    embedded.filter((image) => image.width === 301 && image.height === 274),
  ).toHaveLength(23);
  expect(
    embedded.filter((image) => image.width === 244 && image.height === 239),
  ).toHaveLength(23);
  expect(
    embedded.filter((image) => image.width === 200 && image.height === 182),
  ).toHaveLength(1);
  expect(
    embedded.filter((image) => image.width === 200 && image.height === 195),
  ).toHaveLength(1);

  const sampled = await sampleEmbeddedImages(page, embedded);
  const oriented = sampled.filter(
    (image) =>
      image.width === 200 &&
      (image.height === 182 || image.height === 195) &&
      isRed(image.samples[7]!) &&
      isBlue(image.samples[8]!),
  );
  expect(oriented).toHaveLength(2);

  const detailed = sampled.filter(
    (image) =>
      ((image.width === 301 && image.height === 274) ||
        (image.width === 244 && image.height === 239)) &&
      isRed(image.samples[3]!) &&
      isGreen(image.samples[4]!) &&
      isBlue(image.samples[5]!) &&
      isYellow(image.samples[6]!),
  );
  expect(detailed).toHaveLength(2);

  const zoomedOut = sampled.filter(
    (image) =>
      isWhite(image.samples[0]!) &&
      isWhite(image.samples[1]!) &&
      isPurple(image.samples[2]!),
  );
  expect(zoomedOut).toHaveLength(2);
  for (const image of zoomedOut) {
    expect(
      (image.width === 301 && image.height === 274) ||
        (image.width === 244 && image.height === 239),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('customizes the title bar and side-colored grids from the collapsible options and header side button', async ({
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
  const png = await createSolidPng(page, 120, 120, '#0ea5e9');
  const names = makeNames('R');
  await importFiles(
    page,
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await chooseTheme(page, 'none');

  const sheet = page.getByTestId('sheet-preview');
  const titleBar = sheet.locator('[data-role="title-bar"]');
  const titleBarBackground = sheet.locator(
    '[data-role="title-bar-background"]',
  );
  const titleBarText = sheet.locator('[data-role="title-bar-text"]');
  const firstBorderLine = sheet.locator('[data-role="border-line"]').first();

  await expect(sheet).toHaveAttribute('data-side', 'blue');
  await expect(titleBar).toHaveAttribute('data-side', 'blue');
  await expect(titleBar).toHaveAttribute('data-title', 'GuessBoard');
  await expect(titleBarText).toHaveText('GuessBoard');
  await expect(titleBarBackground).toHaveAttribute('fill', 'rgb(37, 99, 235)');
  await expect(firstBorderLine).toHaveAttribute('stroke', 'rgb(37, 99, 235)');
  const creditLink = page.locator('[data-role="credit-link"]');
  await expect(creditLink).toBeVisible();
  await expect(creditLink).toHaveAttribute('href', SHEET_CREDIT_URL);
  await expect(creditLink).toHaveAttribute('target', '_blank');
  await expect(creditLink).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('[data-role="credit-text"]')).toHaveText(
    CREDIT_TEXT,
  );

  const sideSelector = page.getByRole('group', {
    name: 'Lado de la lámina',
  });
  await expect(sideSelector.getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Cambiar a/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rojo' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(page.getByRole('button', { name: 'Rojo' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(titleBar).toHaveAttribute('data-side', 'red');
  await expect(titleBarBackground).toHaveAttribute('fill', 'rgb(220, 38, 38)');
  await expect(firstBorderLine).toHaveAttribute('stroke', 'rgb(220, 38, 38)');

  const titleBarOption = page.getByRole('checkbox', {
    name: 'Mostrar barra de título',
  });
  const gridColorOption = page.getByRole('checkbox', {
    name: 'Colorear líneas de la cuadrícula',
  });
  await expect(titleBarOption).toBeChecked();
  await expect(gridColorOption).toBeChecked();

  const titleInput = page.getByLabel('Título de la lámina');
  await expect(titleInput).toHaveValue('GuessBoard');
  await titleInput.fill('  Mundo de José  ');
  await expect(titleBarText).toHaveText('Mundo de José');

  await titleBarOption.uncheck();
  await expect(titleBar).toHaveCount(0);
  await expect(firstBorderLine).toHaveAttribute('stroke', 'rgb(220, 38, 38)');
  await gridColorOption.uncheck();
  await expect(firstBorderLine).toHaveAttribute('stroke', '#111827');

  const plainBytes = await fetchSheetDownload(page);
  const plainDocument = await PDFDocument.load(plainBytes);
  const plainTexts = parsePdfContent(
    await extractPageContent(plainDocument, 0),
  ).texts;
  expect(plainTexts).toHaveLength(49);
  expect(plainTexts[48]).toBe(CREDIT_TEXT);
  expect(plainTexts).not.toContain('Mundo de José');
  await expectCreditLinkAnnotation(plainDocument, 0);

  await titleBarOption.check();
  await gridColorOption.check();
  await expect(titleBar).toBeVisible();
  await expect(titleBarBackground).toHaveAttribute('fill', 'rgb(220, 38, 38)');
  await page.setViewportSize({ width: 390, height: 844 });
  const noOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      document.body.scrollWidth <= window.innerWidth,
  );
  expect(noOverflow).toBe(true);

  const markedBytes = await fetchSheetDownload(page);
  const markedDocument = await PDFDocument.load(markedBytes);
  for (const pageIndex of [0, 1]) {
    const parsed = parsePdfContent(
      await extractPageContent(markedDocument, pageIndex),
    );
    expect(parsed.texts).toHaveLength(50);
    expect(parsed.texts[48]).toBe('Mundo de José');
    expect(parsed.texts[49]).toBe(CREDIT_TEXT);
    await expectCreditLinkAnnotation(markedDocument, pageIndex);
  }
  expect(errors).toEqual([]);
});

test('recovers from a failed browser export and bounds image bitmaps during download', async ({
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
  const png = await createSolidPng(page, 120, 120, '#0ea5e9');
  const names = makeNames('Q');
  await importFiles(
    page,
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(
    page.getByText('24 de 24 personajes seleccionados'),
  ).toBeVisible();

  await page.evaluate(() => {
    interface SheetExportWindow extends Window {
      __sheetStats: {
        openBitmaps: number;
        maxOpenBitmaps: number;
        canvases: HTMLCanvasElement[];
      };
      __restoreSheetToBlob: () => void;
    }

    const w = window as unknown as SheetExportWindow;
    const stats = {
      openBitmaps: 0,
      maxOpenBitmaps: 0,
      canvases: [] as HTMLCanvasElement[],
    };
    w.__sheetStats = stats;

    const originalCreateBitmap = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (
      source: ImageBitmapSource,
      options?: ImageBitmapOptions,
    ) => {
      const bitmap = await originalCreateBitmap(source, options);
      stats.openBitmaps += 1;
      stats.maxOpenBitmaps = Math.max(stats.maxOpenBitmaps, stats.openBitmaps);
      const originalClose = bitmap.close.bind(bitmap);
      let closed = false;
      bitmap.close = () => {
        if (!closed) {
          closed = true;
          stats.openBitmaps -= 1;
        }
        originalClose();
      };
      return bitmap;
    };

    const domDocument = window.document;
    const originalCreateElement = domDocument.createElement.bind(domDocument);
    domDocument.createElement = ((
      tagName: string,
      options?: ElementCreationOptions,
    ) => {
      const element = originalCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'canvas') {
        stats.canvases.push(element as HTMLCanvasElement);
      }
      return element;
    }) as typeof domDocument.createElement;

    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function toBlobFail(
      callback: BlobCallback,
    ) {
      callback(null);
    };
    w.__restoreSheetToBlob = () => {
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    };
  });

  await page.getByRole('button', { name: 'Descargar PDF' }).click();
  await expect(
    page.getByText(
      /^No se pudo generar el PDF\. Tus cambios siguen intactos\.$/,
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeEnabled();
  const failedStats = await page.evaluate(() => {
    const w = window as unknown as {
      __sheetStats: {
        openBitmaps: number;
        maxOpenBitmaps: number;
        canvases: HTMLCanvasElement[];
      };
    };
    return {
      openBitmaps: w.__sheetStats.openBitmaps,
      maxOpenBitmaps: w.__sheetStats.maxOpenBitmaps,
      canvasCount: w.__sheetStats.canvases.length,
      allCanvasesCleared: w.__sheetStats.canvases.every(
        (canvas) => canvas.width === 0 && canvas.height === 0,
      ),
    };
  });
  expect(failedStats.openBitmaps).toBe(0);
  expect(failedStats.maxOpenBitmaps).toBeLessThanOrEqual(3);
  expect(failedStats.canvasCount).toBeGreaterThan(0);
  expect(failedStats.allCanvasesCleared).toBe(true);
  await expect(
    page.getByText('24 de 24 personajes seleccionados'),
  ).toBeVisible();

  await page.evaluate(() => {
    const w = window as unknown as {
      __sheetStats: {
        openBitmaps: number;
        maxOpenBitmaps: number;
        canvases: HTMLCanvasElement[];
      };
      __restoreSheetToBlob: () => void;
    };
    w.__sheetStats.openBitmaps = 0;
    w.__sheetStats.maxOpenBitmaps = 0;
    w.__sheetStats.canvases = [];
    w.__restoreSheetToBlob();
  });
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeEnabled();

  const bytes = await fetchSheetDownload(page);
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(2);
  const recoveryStats = await page.evaluate(() => {
    const w = window as unknown as {
      __sheetStats: {
        openBitmaps: number;
        maxOpenBitmaps: number;
        canvases: HTMLCanvasElement[];
      };
    };
    return {
      openBitmaps: w.__sheetStats.openBitmaps,
      maxOpenBitmaps: w.__sheetStats.maxOpenBitmaps,
      canvasCount: w.__sheetStats.canvases.length,
      allCanvasesCleared: w.__sheetStats.canvases.every(
        (canvas) => canvas.width === 0 && canvas.height === 0,
      ),
    };
  });
  expect(recoveryStats.openBitmaps).toBe(0);
  expect(recoveryStats.maxOpenBitmaps).toBeGreaterThan(0);
  expect(recoveryStats.maxOpenBitmaps).toBeLessThanOrEqual(3);
  expect(recoveryStats.canvasCount).toBe(48);
  expect(recoveryStats.allCanvasesCleared).toBe(true);
  expect(errors).toEqual([]);
});
