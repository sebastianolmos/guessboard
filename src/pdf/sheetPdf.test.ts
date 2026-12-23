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
import { describe, expect, it, vi } from 'vitest';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from '../domain/crop';
import { evaluateNameFit, measureLabelTextWidthUnits } from '../domain/nameFit';
import {
  A4_LANDSCAPE,
  createPdfTransform,
  mmToPt,
} from '../domain/pdfTransform';
import { createSheetScene } from '../domain/scene';
import { createMainSlots, swapSlots } from '../domain/session';
import {
  CUT_MARK_THICKNESS_MM,
  DEFAULT_SHEET_TITLE,
  SHEET_CREDIT_URL,
  SHEET_EXPORT_SIDES,
  SHEET_SIDE_COLORS,
  SheetExportNotReadyError,
  SheetTitleNotReadyError,
  buildSheetDrawing,
  createSheetCreditText,
  deriveSceneTitleBarRect,
  type SheetCreditOperation,
  type SheetImageOperation,
  type SheetLabelOperation,
  type SheetLineOperation,
  type SheetTitleOperation,
} from '../domain/sheetDrawing';
import type { CharacterRecord, ImageRecord } from '../domain/session';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import {
  SHEET_EXPORT_RENDER_CONCURRENCY,
  SHEET_PDF_TITLE,
  createSheetPdf,
  type CreateSheetPdfOptions,
} from './sheetPdf';

type Matrix = [number, number, number, number, number, number];

function multiplyMatrices(left: Matrix, right: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = left;
  const [a2, b2, c2, d2, e2, f2] = right;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

const EPS = 0.01;
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lM3G7wAAAABJRU5ErkJggg==',
    'base64',
  ),
);

function expectClose(actual: number, expected: number, tolerance = EPS) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

function makeFixture(
  imageOverrides: (index: number) => Partial<ImageRecord> = () => ({}),
  characterOverrides: (index: number) => Partial<CharacterRecord> = () => ({}),
) {
  const characters: Record<string, CharacterRecord> = {};
  const images: Record<string, ImageRecord> = {};
  const slots = createMainSlots();

  for (let index = 0; index < 24; index += 1) {
    const suffix = String(index + 1).padStart(2, '0');
    const characterId = `character-${suffix}`;
    const imageId = `image-${suffix}`;

    images[imageId] = {
      id: imageId,
      fileName: `foto-${suffix}.jpg`,
      format: 'jpeg',
      width: 1200,
      height: 800,
      original: new Blob([`original-${suffix}`], { type: 'image/jpeg' }),
      thumbnail: new Blob([`thumbnail-${suffix}`], { type: 'image/jpeg' }),
      thumbnailUrl: `blob:${imageId}`,
      ...imageOverrides(index),
    };
    characters[characterId] = {
      id: characterId,
      imageId,
      name: `N${suffix}`,
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
      ...characterOverrides(index),
    };
    slots[index] = characterId;
  }

  return { characters, images, slots };
}

interface ParsedImage {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ParsedLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  color: [number, number, number];
}

interface ParsedRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
  borderThickness: number;
}

interface ParsedText {
  text: string;
  matrix: number[];
}

interface ParsedContent {
  images: ParsedImage[];
  lines: ParsedLine[];
  rectangles: ParsedRectangle[];
  texts: ParsedText[];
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
  const bytes = new Uint8Array(
    hex.match(/.{2}/g)!.map((pair) => Number.parseInt(pair, 16)),
  );
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
}

function parseContent(content: string): ParsedContent {
  const result: ParsedContent = {
    images: [],
    lines: [],
    rectangles: [],
    texts: [],
  };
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

  for (const block of blocks) {
    const matrix = block
      .filter((line) => line.endsWith(' cm'))
      .reduce(
        (combined, line) =>
          multiplyMatrices(
            combined,
            line.slice(0, -3).trim().split(/\s+/).map(Number) as Matrix,
          ),
        [1, 0, 0, 1, 0, 0] as Matrix,
      );

    if (block.some((line) => line.endsWith(' Do'))) {
      const [a, , , d, e, f] = matrix;
      result.images.push({
        x: e,
        y: f,
        width: a,
        height: d,
      });
      continue;
    }

    if (block.some((line) => line === 'BT')) {
      const matrixLine = block.find(
        (line) => line.endsWith(' Tm') || line.endsWith(' Td'),
      );
      const textLine = block.find((line) => line.endsWith(' Tj'));
      if (!matrixLine || !textLine) {
        throw new Error('Malformed text block in PDF content.');
      }
      const matrix = matrixLine.slice(0, -3).trim().split(/\s+/).map(Number);
      const hex = textLine.match(/^<([0-9a-f]+)> Tj$/i);
      if (!hex) {
        throw new Error('Unexpected text encoding in PDF content.');
      }
      result.texts.push({ text: decodeHexText(hex[1]!), matrix });
      continue;
    }

    const widthLine = block.find((line) => /^[-\d.]+ w$/.test(line));

    if (!widthLine) {
      continue;
    }

    const borderThickness = Number(widthLine.split(' ')[0]);
    const cmLine = block.find((line) => line.endsWith(' cm'));

    if (cmLine) {
      const [, , , , e, f] = matrix;
      const lineToPoints = block
        .filter((line) => line.endsWith(' l'))
        .map((line) => line.slice(0, -2).trim().split(/\s+/).map(Number));
      const height = Math.max(
        lineToPoints[0]![1]!,
        lineToPoints[1]?.[1] ?? lineToPoints[0]![1]!,
      );
      const width = Math.max(
        lineToPoints[0]![0]!,
        lineToPoints[1]?.[0] ?? lineToPoints[0]![0]!,
      );
      result.rectangles.push({
        x: e,
        y: f,
        width,
        height,
        borderThickness,
      });
      continue;
    }

    const moveLines = block.filter((line) => line.endsWith(' m'));
    const lineTo = block.find((line) => line.endsWith(' l'));

    if (moveLines.length === 0 || !lineTo) {
      throw new Error('Malformed line block in PDF content.');
    }

    const start = moveLines[moveLines.length - 1]!.slice(0, -2)
      .trim()
      .split(/\s+/)
      .map(Number);
    const end = lineTo.slice(0, -2).trim().split(/\s+/).map(Number);

    const colorLine = block.find((line) => line.endsWith(' RG'));
    const colorValues = colorLine
      ? colorLine.slice(0, -3).trim().split(/\s+/).map(Number)
      : [0, 0, 0];

    result.lines.push({
      x1: start[0]!,
      y1: start[1]!,
      x2: end[0]!,
      y2: end[1]!,
      thickness: borderThickness,
      color: [colorValues[0] ?? 0, colorValues[1] ?? 0, colorValues[2] ?? 0],
    });
  }

  return result;
}

function makeRenderer(options: { delay?: boolean; failKey?: string } = {}) {
  const calls: { key: string; original: Blob }[] = [];
  let active = 0;
  let maxActive = 0;

  const renderImage = vi.fn<NonNullable<CreateSheetPdfOptions['renderImage']>>(
    async (task, original) => {
      calls.push({ key: task.key, original });
      active += 1;
      maxActive = Math.max(maxActive, active);

      try {
        if (options.delay) {
          await new Promise((resolve) => window.setTimeout(resolve, 0));
        }

        if (options.failKey === task.key) {
          throw new Error(`render failed for ${task.key}`);
        }

        return { mimeType: 'image/png' as const, bytes: TINY_PNG };
      } finally {
        active -= 1;
      }
    },
  );

  return {
    renderImage,
    calls,
    activeCount: () => active,
    maxActiveCount: () => maxActive,
  };
}

describe('final sheet PDF adapter', () => {
  it('rejects incomplete work before rendering any image', async () => {
    const renderImage = vi.fn();

    const missingSlot = makeFixture();
    missingSlot.slots[23] = null;
    await expect(
      createSheetPdf({
        slots: missingSlot.slots,
        characters: missingSlot.characters,
        images: missingSlot.images,
        renderImage,
      }),
    ).rejects.toMatchObject({
      name: 'SheetExportNotReadyError',
      readiness: { ready: false, selectedCount: 23, readyCount: 23 },
    });

    const blockedName = makeFixture(undefined, (index) =>
      index === 0 ? { name: 'Alejandra Maximiliana de la Fuente' } : {},
    );
    await expect(
      createSheetPdf({
        slots: blockedName.slots,
        characters: blockedName.characters,
        images: blockedName.images,
        renderImage,
      }),
    ).rejects.toBeInstanceOf(SheetExportNotReadyError);

    const missingGlyph = makeFixture(undefined, (index) =>
      index === 1 ? { name: 'Ana 😀' } : {},
    );
    await expect(
      createSheetPdf({
        slots: missingGlyph.slots,
        characters: missingGlyph.characters,
        images: missingGlyph.images,
        renderImage,
      }),
    ).rejects.toBeInstanceOf(SheetExportNotReadyError);

    const missingImage = makeFixture();
    delete missingImage.images[
      missingImage.characters['character-03']!.imageId
    ];
    await expect(
      createSheetPdf({
        slots: missingImage.slots,
        characters: missingImage.characters,
        images: missingImage.images,
        renderImage,
      }),
    ).rejects.toBeInstanceOf(SheetExportNotReadyError);
    expect(renderImage).not.toHaveBeenCalled();
  });

  it('writes blue then red A4 pages with matching geometry, accents and optional cut marks', async () => {
    const fixture = makeFixture(undefined, (index) => {
      if (index === 0) {
        return { name: '  José Peña  ' };
      }
      if (index === 1) {
        return {
          name: 'Müller',
          focalPoint: { x: 0.25, y: 0.75 },
          zoom: 1.8,
        };
      }
      return {};
    });
    const slots = swapSlots(fixture.slots, 0, 1);
    const renderer = makeRenderer();
    const bytes = await createSheetPdf({
      slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: renderer.renderImage,
      includeCutMarks: true,
    });

    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(renderer.calls).toHaveLength(48);
    expect(new Set(renderer.calls.map((call) => call.key)).size).toBe(48);
    const expectedOriginals = new Set(
      Object.values(fixture.images).map((image) => image.original),
    );
    for (const call of renderer.calls) {
      expect(expectedOriginals.has(call.original)).toBe(true);
    }

    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(2);
    expect(document.getTitle()).toBe(SHEET_PDF_TITLE);
    expect(document.getCreator()).toBe('GuessBoard');
    expect(
      document.context.enumerateIndirectObjects().some(([, object]) => {
        if (!(object instanceof PDFDict)) {
          return false;
        }
        const baseFont = object.get(PDFName.of('BaseFont'));
        const encoding = object.get(PDFName.of('Encoding'));
        return (
          baseFont?.toString() === '/Helvetica' &&
          encoding?.toString() === '/WinAnsiEncoding'
        );
      }),
    ).toBe(true);

    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );

    for (const [pageIndex, side] of SHEET_EXPORT_SIDES.entries()) {
      const page = document.getPages()[pageIndex]!;
      const size = page.getSize();
      expectClose(size.width, mmToPt(297));
      expectClose(size.height, mmToPt(210));
      expect(page.getRotation().angle).toBe(0);

      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
        main: slots,
      });
      const operations = buildSheetDrawing(scene, transform, {
        characters: fixture.characters,
        images: fixture.images,
        includeCutMarks: true,
      });
      const expectedImages = operations.filter(
        (operation): operation is SheetImageOperation =>
          operation.kind === 'image',
      );
      const expectedLabels = operations.filter(
        (operation): operation is SheetLabelOperation =>
          operation.kind === 'label',
      );
      const expectedLines = operations.filter(
        (operation): operation is SheetLineOperation =>
          operation.kind === 'line',
      );
      const expectedTitle = operations.find(
        (operation): operation is SheetTitleOperation =>
          operation.kind === 'title',
      );
      const expectedCredit = operations.find(
        (operation): operation is SheetCreditOperation =>
          operation.kind === 'credit',
      )!;
      const parsed = parseContent(
        await extractPageContent(document, pageIndex),
      );
      expect(parsed.images).toHaveLength(48);
      expect(parsed.texts).toHaveLength(50);
      expect(parsed.lines).toHaveLength(expectedLines.length);
      expect(parsed.lines.length).toBe(
        scene.main.borderSegments.length +
          scene.secret.borderSegments.length +
          8,
      );
      expect(parsed.rectangles).toHaveLength(2);

      expectClose(parsed.rectangles[0]!.x, transform.toPdfRect(scene.sheet).x);
      expectClose(parsed.rectangles[0]!.y, transform.toPdfRect(scene.sheet).y);
      expectClose(
        parsed.rectangles[0]!.width,
        transform.toPdfRect(scene.sheet).width,
      );
      expectClose(
        parsed.rectangles[0]!.height,
        transform.toPdfRect(scene.sheet).height,
      );
      const titleRect = transform.toPdfRect(deriveSceneTitleBarRect(scene));
      expectClose(parsed.rectangles[1]!.x, titleRect.x);
      expectClose(parsed.rectangles[1]!.y, titleRect.y);
      expectClose(parsed.rectangles[1]!.width, titleRect.width);
      expectClose(parsed.rectangles[1]!.height, titleRect.height);

      for (const [index, expected] of expectedImages.entries()) {
        const actual = parsed.images[index]!;
        expectClose(actual.x, expected.rect.x);
        expectClose(actual.y, expected.rect.y);
        expectClose(actual.width, expected.rect.width);
        expectClose(actual.height, expected.rect.height);
      }

      for (const [index, expected] of expectedLabels.entries()) {
        const actual = parsed.texts[index]!;
        expect(actual.text).toBe(expected.text);
        const width =
          (measureLabelTextWidthUnits(expected.text) / 1000) * expected.size;
        expectClose(actual.matrix[4]!, expected.center.x - width / 2);
        expectClose(actual.matrix[5]!, expected.center.y);
      }

      for (const [index, expected] of expectedLines.entries()) {
        const actual = parsed.lines[index]!;
        expectClose(actual.x1, expected.start.x);
        expectClose(actual.y1, expected.start.y);
        expectClose(actual.x2, expected.end.x);
        expectClose(actual.y2, expected.end.y);
        expectClose(actual.thickness, expected.thickness);
        expectClose(actual.color[0], expected.color.r);
        expectClose(actual.color[1], expected.color.g);
        expectClose(actual.color[2], expected.color.b);
      }

      for (const line of parsed.lines.slice(expectedLines.length - 8)) {
        expectClose(
          line.thickness,
          transform.toPdfLength(CUT_MARK_THICKNESS_MM),
        );
        const x1Mm = line.x1 / (72 / 25.4) - transform.offsetX;
        const x2Mm = line.x2 / (72 / 25.4) - transform.offsetX;
        const y1Mm = 210 - transform.offsetY - line.y1 / (72 / 25.4);
        const y2Mm = 210 - transform.offsetY - line.y2 / (72 / 25.4);
        const outside =
          x1Mm < 0 ||
          x2Mm < 0 ||
          x1Mm > 271 ||
          x2Mm > 271 ||
          y1Mm < 0 ||
          y2Mm < 0 ||
          y1Mm > 192 ||
          y2Mm > 192;
        expect(outside).toBe(true);
        for (const value of [line.x1, line.x2]) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(mmToPt(297));
        }
        for (const value of [line.y1, line.y2]) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(mmToPt(210));
        }
      }

      expect(expectedTitle).toBeDefined();
      const parsedTitle = parsed.texts[48]!;
      expect(parsedTitle.text).toBe(expectedTitle!.text);
      expect(Math.abs(parsedTitle.matrix[0]!)).toBeLessThan(0.001);
      expect(Math.abs(parsedTitle.matrix[1]!)).toBeGreaterThan(0.5);
      expect(Math.abs(parsedTitle.matrix[2]!)).toBeGreaterThan(0.5);
      expect(Math.abs(parsedTitle.matrix[3]!)).toBeLessThan(0.001);
      const parsedCredit = parsed.texts[49]!;
      expect(parsedCredit.text).toBe(createSheetCreditText());
      expect(parsedCredit.text).toContain('Creado por solmos.dev');
      expect(Math.abs(parsedCredit.matrix[1]!)).toBeGreaterThan(0.5);
      expect(Math.abs(parsedCredit.matrix[2]!)).toBeGreaterThan(0.5);

      const annotations = page.node.Annots();
      expect(annotations?.size()).toBe(1);
      const annotation = annotations!.lookup(0, PDFDict);
      expect(annotation.get(PDFName.of('Subtype'))?.toString()).toBe('/Link');
      const annotationRect = annotation
        .lookup(PDFName.of('Rect'), PDFArray)
        .asArray()
        .map((value) => (value as PDFNumber).asNumber());
      expectClose(annotationRect[0]!, expectedCredit.linkRect.x);
      expectClose(annotationRect[1]!, expectedCredit.linkRect.y);
      expectClose(
        annotationRect[2]!,
        expectedCredit.linkRect.x + expectedCredit.linkRect.width,
      );
      expectClose(
        annotationRect[3]!,
        expectedCredit.linkRect.y + expectedCredit.linkRect.height,
      );
      const action = annotation.lookup(PDFName.of('A'), PDFDict);
      expect(action.get(PDFName.of('S'))?.toString()).toBe('/URI');
      expect(action.lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(
        SHEET_CREDIT_URL,
      );

      const normalizedNames = parsed.texts.map((text) => text.text);
      expect(
        normalizedNames.filter((text) => text === 'José Peña'),
      ).toHaveLength(2);
      expect(normalizedNames.filter((text) => text === 'Müller')).toHaveLength(
        2,
      );
      expect(normalizedNames).not.toContain('José Peña ');
      expect(normalizedNames).not.toContain('Ana 😀');

      const expectedSecretFirst =
        fixture.characters[scene.secret.cells[0]!.characterId!]!.name;
      const expectedMainFirst =
        fixture.characters[scene.main.cells[0]!.characterId!]!.name;
      expect(parsed.texts[0]!.text).toBe(expectedMainFirst.trim());
      expect(parsed.texts[24]!.text).toBe(expectedSecretFirst.trim());
    }

    const pageOneTexts = parseContent(
      await extractPageContent(document, 0),
    ).texts.map((text) => text.text);
    const pageTwoTexts = parseContent(
      await extractPageContent(document, 1),
    ).texts.map((text) => text.text);
    expect(pageOneTexts[24]).not.toBe(pageTwoTexts[24]);

    const withoutMarks = await createSheetPdf({
      slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: makeRenderer().renderImage,
    });
    const plainDocument = await PDFDocument.load(withoutMarks);
    const plainScene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: slots,
    });
    const plainLines = parseContent(
      await extractPageContent(plainDocument, 0),
    ).lines;
    expect(plainLines).toHaveLength(
      plainScene.main.borderSegments.length +
        plainScene.secret.borderSegments.length,
    );
    for (const line of plainLines) {
      expectClose(line.color[0], SHEET_SIDE_COLORS.blue.r);
      expectClose(line.color[1], SHEET_SIDE_COLORS.blue.g);
      expectClose(line.color[2], SHEET_SIDE_COLORS.blue.b);
    }
  });

  it('applies title bar and grid color options and rejects an unprintable title before rendering', async () => {
    const fixture = makeFixture();
    const renderer = makeRenderer();
    const defaults = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: renderer.renderImage,
      title: '  Mundo de José  ',
    });
    const defaultDocument = await PDFDocument.load(defaults);
    for (const [pageIndex, side] of SHEET_EXPORT_SIDES.entries()) {
      const parsed = parseContent(
        await extractPageContent(defaultDocument, pageIndex),
      );
      expect(parsed.texts).toHaveLength(50);
      expect(parsed.texts[48]!.text).toBe('Mundo de José');
      expect(parsed.texts[49]!.text).toBe(createSheetCreditText());
      const sideColor = SHEET_SIDE_COLORS[side];
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
        main: fixture.slots,
      });
      const borderCount =
        scene.main.borderSegments.length + scene.secret.borderSegments.length;
      expect(parsed.lines).toHaveLength(borderCount);
      for (const line of parsed.lines) {
        expectClose(line.color[0], sideColor.r);
        expectClose(line.color[1], sideColor.g);
        expectClose(line.color[2], sideColor.b);
      }
    }

    const plainRenderer = makeRenderer();
    const plain = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: plainRenderer.renderImage,
      includeTitleBar: false,
      colorGridLines: false,
    });
    const plainDocumentResult = await PDFDocument.load(plain);
    for (const pageIndex of [0, 1]) {
      const parsed = parseContent(
        await extractPageContent(plainDocumentResult, pageIndex),
      );
      expect(parsed.texts).toHaveLength(49);
      expect(parsed.texts[48]!.text).toBe(createSheetCreditText());
      expect(parsed.rectangles).toHaveLength(1);
      const plainPage = plainDocumentResult.getPages()[pageIndex]!;
      const annotations = plainPage.node.Annots();
      expect(annotations?.size()).toBe(1);
      const annotation = annotations!.lookup(0, PDFDict);
      const action = annotation.lookup(PDFName.of('A'), PDFDict);
      expect(action.lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(
        SHEET_CREDIT_URL,
      );
      for (const line of parsed.lines) {
        expectClose(line.color[0], 0);
        expectClose(line.color[1], 0);
        expectClose(line.color[2], 0);
      }
    }
    expect(plainRenderer.calls).toHaveLength(48);

    const invalidRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        renderImage: invalidRenderer.renderImage,
        title: '   ',
      }),
    ).rejects.toBeInstanceOf(SheetTitleNotReadyError);
    expect(invalidRenderer.renderImage).not.toHaveBeenCalled();

    const ignoredTitle = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: makeRenderer().renderImage,
      includeTitleBar: false,
      title: '   ',
    });
    expect((await PDFDocument.load(ignoredTitle)).getPageCount()).toBe(2);
    expect(DEFAULT_SHEET_TITLE).toBe('GuessBoard');
  });

  it('exports low resolution images with reduced pixel dimensions and fixed physical bounds', async () => {
    const fixture = makeFixture(() => ({ width: 200, height: 400 }));
    const renderer = makeRenderer();
    const bytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: renderer.renderImage,
    });
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(2);
    expect(renderer.calls).toHaveLength(48);

    const mainTasks = renderer.renderImage.mock.calls.filter(
      ([task]) => task.shape === 'main',
    );
    const secretTasks = renderer.renderImage.mock.calls.filter(
      ([task]) => task.shape === 'secret',
    );
    expect(mainTasks).toHaveLength(24);
    expect(secretTasks).toHaveLength(24);
    for (const [task] of mainTasks) {
      expect(task.targetPixels).toEqual({ width: 301, height: 274 });
      expect(task.outputPixels).toEqual({ width: 200, height: 182 });
    }
    for (const [task] of secretTasks) {
      expect(task.targetPixels).toEqual({ width: 244, height: 239 });
      expect(task.outputPixels).toEqual({ width: 200, height: 195 });
    }

    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const expectedImages = buildSheetDrawing(scene, transform, {
      characters: fixture.characters,
      images: fixture.images,
    }).filter(
      (operation): operation is SheetImageOperation =>
        operation.kind === 'image',
    );
    const parsed = parseContent(await extractPageContent(document, 0));
    expect(parsed.images).toHaveLength(48);
    for (const [index, expected] of expectedImages.entries()) {
      const actual = parsed.images[index]!;
      expectClose(actual.x, expected.rect.x);
      expectClose(actual.y, expected.rect.y);
      expectClose(actual.width, expected.rect.width);
      expectClose(actual.height, expected.rect.height);
    }
  });

  it('bounds render concurrency and recovers after an export failure', async () => {
    const fixture = makeFixture();
    const renderer = makeRenderer({ delay: true });
    const bytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: renderer.renderImage,
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    expect(renderer.maxActiveCount()).toBe(SHEET_EXPORT_RENDER_CONCURRENCY);
    expect(renderer.activeCount()).toBe(0);

    const failingKey = 'character-05:main';
    const failingRenderer = makeRenderer({
      delay: true,
      failKey: failingKey,
    });
    const snapshotSlots = [...fixture.slots];
    const snapshotName = fixture.characters['character-05']!.name;

    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        renderImage: failingRenderer.renderImage,
      }),
    ).rejects.toThrow(`render failed for ${failingKey}`);
    expect(failingRenderer.activeCount()).toBe(0);
    expect(failingRenderer.maxActiveCount()).toBeLessThanOrEqual(
      SHEET_EXPORT_RENDER_CONCURRENCY,
    );
    expect(fixture.slots).toEqual(snapshotSlots);
    expect(fixture.characters['character-05']!.name).toBe(snapshotName);

    const recoveryRenderer = makeRenderer();
    const recoveredBytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: recoveryRenderer.renderImage,
    });
    expect((await PDFDocument.load(recoveredBytes)).getPageCount()).toBe(2);
    expect(recoveryRenderer.calls).toHaveLength(48);
  });

  it('keeps crop rectangles in sync with applied framing on both sides', async () => {
    const fixture = makeFixture(undefined, (index) =>
      index === 0
        ? { focalPoint: { x: 0.2, y: 0.65 }, zoom: 0.2 }
        : index === 1
          ? { focalPoint: { x: 0.8, y: 0.3 }, zoom: 2.5 }
          : {},
    );
    const renderer = makeRenderer();
    await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: renderer.renderImage,
    });

    for (const [task] of renderer.renderImage.mock.calls) {
      const character = fixture.characters[task.characterId]!;
      const image = fixture.images[character.imageId]!;
      const framing = calculateFraming(
        { width: image.width, height: image.height },
        GUESSBOARD_CROP_TARGETS,
        { focalPoint: character.focalPoint, zoom: character.zoom },
      );
      expect(task.cropRect).toEqual(framing[task.shape]);
    }

    const zoomedOut = renderer.renderImage.mock.calls.find(
      ([task]) => task.characterId === 'character-01' && task.shape === 'main',
    )![0];
    expect(zoomedOut.cropRect.x).toBeLessThan(0);
    expect(zoomedOut.cropRect.y).toBeLessThan(0);
    expect(zoomedOut.cropRect.width).toBeGreaterThan(1200);
    expect(zoomedOut.outputPixels).toEqual(zoomedOut.targetPixels);

    const zoomedIn = renderer.renderImage.mock.calls.find(
      ([task]) =>
        task.characterId === 'character-02' && task.shape === 'secret',
    )![0];
    expect(zoomedIn.cropRect.width).toBeLessThan(400);
    expect(zoomedIn.outputPixels).toEqual(zoomedIn.targetPixels);
    expect(
      evaluateNameFit(fixture.characters['character-01']!.name).ready,
    ).toBe(true);
  });
});
