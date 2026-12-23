import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
import {
  A4_LANDSCAPE,
  createPdfTransform,
  type PdfTransform,
} from '../domain/pdfTransform';
import { createSheetScene } from '../domain/scene';
import {
  createMainSlots,
  swapSlots,
  type CharacterRecord,
  type ImageRecord,
} from '../domain/session';
import {
  SheetExportNotReadyError,
  SheetTitleNotReadyError,
  createSheetCreditText,
  type SheetExportImageTask,
} from '../domain/sheetDrawing';
import { THEME_FONT_FACES, type ThemedFontId } from '../domain/printFonts';
import {
  MISTERIO_SHEET_THEME,
  MISTERIO_THEME,
  THEMED_SHEET_THEMES,
  buildThemedSheetPlan,
  type ThemePathCommand,
  type ThemePathOperation,
  type ThemedSheetOperation,
  type ThemedSheetPlan,
  type ThemedSheetThemeDefinition,
} from '../domain/sheetTheme';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import { createSheetPdf } from './sheetPdf';
import {
  ThemeFontUnavailableError,
  getRequiredThemeFontIds,
  type ThemeFontAssets,
} from './themeFonts';

const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lM3G7wAAAABJRU5ErkJggg==',
    'base64',
  ),
);

function readThemeFonts(): ThemeFontAssets {
  const assets: ThemeFontAssets = {};

  for (const [fontId, face] of Object.entries(THEME_FONT_FACES) as [
    ThemedFontId,
    (typeof THEME_FONT_FACES)[ThemedFontId],
  ][]) {
    assets[fontId] = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts', face.file)),
    );
  }

  return assets;
}

const THEME_FONTS: ThemeFontAssets = readThemeFonts();

const EPS = 0.05;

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
      fileName: `foto-${suffix}.png`,
      format: 'png',
      width: 1200,
      height: 800,
      original: new Blob([`original-${suffix}`], { type: 'image/png' }),
      thumbnail: new Blob([`thumbnail-${suffix}`], { type: 'image/png' }),
      thumbnailUrl: `blob:${imageId}`,
      ...imageOverrides(index),
    };
    characters[characterId] = {
      id: characterId,
      imageId,
      name: `Personaje ${index + 1}`,
      focalPoint: { x: 0.5, y: 0.5 },
      zoom: 1,
      ...characterOverrides(index),
    };
    slots[index] = characterId;
  }

  return { characters, images, slots };
}

function makeRenderer(options: { failKey?: string } = {}) {
  const calls: { task: SheetExportImageTask; original: Blob }[] = [];
  const renderImage = vi.fn(
    async (task: SheetExportImageTask, original: Blob) => {
      calls.push({ task, original });

      if (options.failKey === task.key) {
        throw new Error(`render failed for ${task.key}`);
      }

      return { mimeType: 'image/png' as const, bytes: TINY_PNG };
    },
  );

  return { renderImage, calls };
}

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

function transformPoint(matrix: Matrix, x: number, y: number) {
  const [a, b, c, d, e, f] = matrix;
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

function parseRgb(values: number[]) {
  return {
    r: values[0] ?? 0,
    g: values[1] ?? 0,
    b: values[2] ?? 0,
  };
}

interface PdfColor {
  r: number;
  g: number;
  b: number;
}

interface PdfPathCommand {
  type: 'M' | 'L' | 'C' | 'Z';
  points: number[];
}

interface ParsedPathOperation {
  kind: 'path';
  commands: PdfPathCommand[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  paint: 'fill' | 'stroke' | 'both';
  fillColor: PdfColor | null;
  strokeColor: PdfColor | null;
  lineWidthPt: number;
  operator: string;
}

interface ParsedImageOperation {
  kind: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ParsedTextOperation {
  kind: 'text';
  text: string;
  font: string;
  fontSize: number;
  color: PdfColor | null;
  matrix: number[];
  start: { x: number; y: number };
}

type ParsedOperation =
  ParsedPathOperation | ParsedImageOperation | ParsedTextOperation;

interface FontDecodeInfo {
  kind: string;
  decodeHex: (hex: string) => string;
}

function parseToUnicodeCMap(cmap: string): Map<string, string> {
  const map = new Map<string, string>();
  const bfcharBlocks = cmap.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? [];

  for (const block of bfcharBlocks) {
    for (const match of block.matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g,
    )) {
      const source = match[1]!.toUpperCase();
      const target = match[2]!.toUpperCase();
      let text = '';
      for (let index = 0; index < target.length; index += 4) {
        text += String.fromCharCode(
          Number.parseInt(target.slice(index, index + 4), 16),
        );
      }
      map.set(source, text);
    }
  }

  const bfrangeBlocks = cmap.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? [];

  for (const block of bfrangeBlocks) {
    for (const match of block.matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]+)\])/g,
    )) {
      const start = Number.parseInt(match[1]!, 16);
      const end = Number.parseInt(match[2]!, 16);
      const width = match[1]!.length;

      if (match[4]) {
        const base = Number.parseInt(match[4], 16);
        for (let code = start; code <= end; code += 1) {
          map.set(
            code.toString(16).toUpperCase().padStart(width, '0'),
            String.fromCodePoint(base + code - start),
          );
        }
      } else if (match[5]) {
        const destinations = Array.from(match[5].matchAll(/<([0-9a-fA-F]+)>/g));
        destinations.forEach((destination, offset) => {
          const code = start + offset;
          if (code > end) {
            return;
          }
          const target = destination[1]!;
          let text = '';
          for (let index = 0; index < target.length; index += 4) {
            text += String.fromCharCode(
              Number.parseInt(target.slice(index, index + 4), 16),
            );
          }
          map.set(code.toString(16).toUpperCase().padStart(width, '0'), text);
        });
      }
    }
  }

  return map;
}

function getPageContent(document: PDFDocument, pageIndex: number): string {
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

function buildFontDecodeMap(
  document: PDFDocument,
  pageIndex: number,
): Map<string, FontDecodeInfo> {
  const page = document.getPages()[pageIndex]!;
  const resources = page.node.Resources();
  const fontDict = resources?.lookup(PDFName.of('Font'), PDFDict);
  const map = new Map<string, FontDecodeInfo>();

  if (!fontDict) {
    return map;
  }

  for (const [key, value] of fontDict.entries()) {
    const fontObject = document.context.lookup(value, PDFDict);
    const baseFont = fontObject.get(PDFName.of('BaseFont'))?.toString() ?? '';
    const kind =
      (Object.entries(THEME_FONT_FACES).find(([, face]) =>
        baseFont.includes(face.postscriptName),
      )?.[0] as ThemedFontId | undefined) ??
      (baseFont.includes('Helvetica') ? 'helvetica' : 'other');
    const toUnicodeRef = fontObject.get(PDFName.of('ToUnicode'));
    const cmap = new Map<string, string>();

    if (toUnicodeRef) {
      const stream = document.context.lookup(toUnicodeRef);

      if (stream instanceof PDFRawStream) {
        const cmapText = new TextDecoder().decode(
          decodePDFRawStream(stream).decode(),
        );
        for (const [source, target] of parseToUnicodeCMap(cmapText)) {
          cmap.set(source, target);
        }
      }
    }

    map.set(key.toString(), {
      kind,
      decodeHex(hex: string): string {
        if (kind === 'helvetica') {
          const bytes = new Uint8Array(
            hex.match(/.{2}/g)?.map((pair) => Number.parseInt(pair, 16)) ?? [],
          );
          return new TextDecoder('windows-1252').decode(bytes);
        }

        let result = '';
        for (let index = 0; index < hex.length; index += 4) {
          const code = hex.slice(index, index + 4).toUpperCase();
          result += cmap.get(code) ?? '';
        }
        return result;
      },
    });
  }

  return map;
}

function parsePdfOperations(
  content: string,
  fonts: Map<string, FontDecodeInfo>,
): ParsedOperation[] {
  const operations: ParsedOperation[] = [];
  const identity: Matrix = [1, 0, 0, 1, 0, 0];
  let state: {
    ctm: Matrix;
    fillColor: PdfColor | null;
    strokeColor: PdfColor | null;
    lineWidth: number;
  } = {
    ctm: identity,
    fillColor: null,
    strokeColor: null,
    lineWidth: 0,
  };
  const stack: (typeof state)[] = [];
  let path: PdfPathCommand[] = [];
  let pendingClip = false;
  let inText = false;
  let textFontKey = '';
  let textFontSize = 0;
  let textMatrix: Matrix = identity;
  let textHex = '';
  let textColor: PdfColor | null = null;

  function resetPath() {
    path = [];
    pendingClip = false;
  }

  function paintPath(operator: string) {
    if (pendingClip || operator === 'n') {
      resetPath();
      return;
    }

    const paint =
      operator === 'S' || operator === 's'
        ? 'stroke'
        : operator === 'B' ||
            operator === 'B*' ||
            operator === 'b' ||
            operator === 'b*'
          ? 'both'
          : 'fill';
    const points: { x: number; y: number }[] = [];

    for (const command of path) {
      for (let index = 0; index + 1 < command.points.length; index += 2) {
        points.push({
          x: command.points[index]!,
          y: command.points[index + 1]!,
        });
      }
    }

    if (points.length === 0) {
      resetPath();
      return;
    }

    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const determinant =
      state.ctm[0] * state.ctm[3] - state.ctm[1] * state.ctm[2];
    const scale = Math.sqrt(Math.abs(determinant));

    operations.push({
      kind: 'path',
      commands: path,
      bounds: {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      },
      paint,
      fillColor: paint === 'stroke' ? null : state.fillColor,
      strokeColor: paint === 'fill' ? null : state.strokeColor,
      lineWidthPt: state.lineWidth * scale,
      operator,
    });
    resetPath();
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line) {
      continue;
    }

    if (line === 'q') {
      stack.push({
        ...state,
        ctm: [...state.ctm] as Matrix,
      });
      continue;
    }

    if (line === 'Q') {
      state = stack.pop() ?? {
        ctm: identity,
        fillColor: null,
        strokeColor: null,
        lineWidth: 0,
      };
      continue;
    }

    if (line === 'BT') {
      inText = true;
      textHex = '';
      textColor = null;
      textFontKey = '';
      textFontSize = 0;
      textMatrix = identity;
      continue;
    }

    if (line === 'ET') {
      const font = fonts.get(textFontKey);
      operations.push({
        kind: 'text',
        text: font ? font.decodeHex(textHex) : '',
        font: font?.kind ?? 'unknown',
        fontSize: textFontSize,
        color: textColor,
        matrix: textMatrix,
        start: { x: textMatrix[4], y: textMatrix[5] },
      });
      inText = false;
      continue;
    }

    if (inText) {
      if (line.endsWith(' rg')) {
        state.fillColor = parseRgb(
          line.slice(0, -3).trim().split(/\s+/).map(Number),
        );
        textColor = state.fillColor;
        continue;
      }

      if (line.endsWith(' Tf')) {
        const [fontKey, size] = line.slice(0, -3).trim().split(/\s+/);
        textFontKey = fontKey ?? '';
        textFontSize = Number(size);
        continue;
      }

      if (line.endsWith(' Tm')) {
        textMatrix = line
          .slice(0, -3)
          .trim()
          .split(/\s+/)
          .map(Number) as Matrix;
        continue;
      }

      if (line.endsWith(' Tj')) {
        const match = line.match(/^<([0-9a-fA-F]+)> Tj$/);
        if (!match) {
          throw new Error(`Unexpected text operator: ${line}`);
        }
        textHex += match[1]!;
        continue;
      }

      continue;
    }

    if (line.endsWith(' cm')) {
      const values = line
        .slice(0, -3)
        .trim()
        .split(/\s+/)
        .map(Number) as Matrix;
      state.ctm = multiplyMatrices(state.ctm, values);
      continue;
    }

    if (line.endsWith(' w')) {
      state.lineWidth = Number(line.slice(0, -2).trim().split(/\s+/)[0]);
      continue;
    }

    if (line.endsWith(' RG')) {
      state.strokeColor = parseRgb(
        line.slice(0, -3).trim().split(/\s+/).map(Number),
      );
      continue;
    }

    if (line.endsWith(' rg')) {
      state.fillColor = parseRgb(
        line.slice(0, -3).trim().split(/\s+/).map(Number),
      );
      continue;
    }

    if (line === 'W' || line === 'W*') {
      pendingClip = true;
      continue;
    }

    if (line.endsWith(' Do')) {
      const origin = transformPoint(state.ctm, 0, 0);
      const unitX = transformPoint(state.ctm, 1, 0);
      const unitY = transformPoint(state.ctm, 0, 1);
      operations.push({
        kind: 'image',
        x: origin.x,
        y: origin.y,
        width: unitX.x - origin.x,
        height: unitY.y - origin.y,
      });
      continue;
    }

    if (line.endsWith(' re')) {
      continue;
    }

    if (line.endsWith(' m') || line.endsWith(' l')) {
      const type = line.endsWith(' m') ? 'M' : 'L';
      const [x, y] = line.slice(0, -2).trim().split(/\s+/).map(Number);
      const point = transformPoint(state.ctm, x ?? 0, y ?? 0);
      const previous = path[path.length - 1];

      if (
        type === 'M' &&
        previous?.type === 'M' &&
        Math.abs(previous.points[0]! - point.x) < 1e-9 &&
        Math.abs(previous.points[1]! - point.y) < 1e-9
      ) {
        continue;
      }

      path.push({ type, points: [point.x, point.y] });
      continue;
    }

    if (line.endsWith(' c')) {
      const values = line.slice(0, -2).trim().split(/\s+/).map(Number);
      const points: number[] = [];
      for (let index = 0; index < 6; index += 2) {
        const point = transformPoint(
          state.ctm,
          values[index] ?? 0,
          values[index + 1] ?? 0,
        );
        points.push(point.x, point.y);
      }
      path.push({ type: 'C', points });
      continue;
    }

    if (line === 'h') {
      path.push({ type: 'Z', points: [] });
      continue;
    }

    if (
      line === 'S' ||
      line === 's' ||
      line === 'f' ||
      line === 'F' ||
      line === 'f*' ||
      line === 'B' ||
      line === 'B*' ||
      line === 'b' ||
      line === 'b*' ||
      line === 'n'
    ) {
      paintPath(line);
    }
  }

  return operations;
}

function transformPathCommands(
  commands: readonly ThemePathCommand[],
  transform: PdfTransform,
): PdfPathCommand[] {
  return commands.map((command) => {
    if (command.type === 'Z') {
      return { type: 'Z', points: [] };
    }

    if (command.type === 'M' || command.type === 'L') {
      const point = transform.toPdfPoint({ x: command.x, y: command.y });
      return { type: command.type, points: [point.x, point.y] };
    }

    const c1 = transform.toPdfPoint({ x: command.c1x, y: command.c1y });
    const c2 = transform.toPdfPoint({ x: command.c2x, y: command.c2y });
    const end = transform.toPdfPoint({ x: command.x, y: command.y });
    return {
      type: 'C',
      points: [c1.x, c1.y, c2.x, c2.y, end.x, end.y],
    };
  });
}

function expectColor(actual: PdfColor | null, expected: PdfColor) {
  expect(actual).not.toBeNull();
  expectClose(actual!.r, expected.r, 0.002);
  expectClose(actual!.g, expected.g, 0.002);
  expectClose(actual!.b, expected.b, 0.002);
}

function expectCommands(actual: PdfPathCommand[], expected: PdfPathCommand[]) {
  expect(actual.map((command) => command.type)).toEqual(
    expected.map((command) => command.type),
  );
  let maxDelta = 0;

  for (const [index, expectedCommand] of expected.entries()) {
    const actualCommand = actual[index]!;
    expect(actualCommand.points).toHaveLength(expectedCommand.points.length);
    for (const [
      pointIndex,
      expectedPoint,
    ] of expectedCommand.points.entries()) {
      const point = actualCommand.points[pointIndex]!;
      expect(Number.isFinite(point)).toBe(true);
      maxDelta = Math.max(maxDelta, Math.abs(point - expectedPoint));
    }
  }

  expect(maxDelta).toBeLessThanOrEqual(0.06);
}

function expectPdfMatchesPlan(
  operations: ParsedOperation[],
  plan: ThemedSheetPlan,
  transform: PdfTransform,
) {
  const expectedOperations = plan.operations;
  expect(operations).toHaveLength(expectedOperations.length);

  for (const [index, expected] of expectedOperations.entries()) {
    const actual = operations[index]!;
    compareOperation(actual, expected, transform, index);
  }
}

function compareOperation(
  actual: ParsedOperation,
  expected: ThemedSheetOperation,
  transform: PdfTransform,
  index: number,
) {
  if (expected.kind === 'image') {
    expect(actual.kind, `operation ${index} ${expected.key}`).toBe('image');
    if (actual.kind !== 'image') {
      return;
    }
    const rect = transform.toPdfRect(expected.rect);
    expectClose(actual.x, rect.x, 0.02);
    expectClose(actual.y, rect.y, 0.02);
    expectClose(actual.width, rect.width, 0.02);
    expectClose(actual.height, rect.height, 0.02);
    return;
  }

  if (expected.kind === 'text') {
    expect(actual.kind, `operation ${index} ${expected.key}`).toBe('text');
    if (actual.kind !== 'text') {
      return;
    }
    expect(actual.text).toBe(expected.text);
    expect(actual.font).toBe(expected.font);
    expectClose(actual.fontSize, expected.fontSizePt, 0.01);
    if (actual.color) {
      expectColor(actual.color, expected.color);
    }
    const center = transform.toPdfPoint(expected.center);
    const widthPt = transform.toPdfLength(expected.widthMm);
    const radians = (expected.rotation * Math.PI) / 180;
    const directionX = Math.cos(radians);
    const directionY = Math.sin(radians);
    expectClose(actual.start.x, center.x - (directionX * widthPt) / 2, 0.03);
    expectClose(actual.start.y, center.y - (directionY * widthPt) / 2, 0.03);
    expectClose(actual.matrix[0]!, directionX, 0.01);
    expectClose(actual.matrix[1]!, directionY, 0.01);
    expectClose(actual.matrix[2]!, -directionY, 0.01);
    expectClose(actual.matrix[3]!, directionX, 0.01);
    return;
  }

  expect(actual.kind, `operation ${index} ${expected.key}`).toBe('path');
  if (actual.kind !== 'path') {
    return;
  }

  if (expected.kind === 'rect') {
    const rect = transform.toPdfRect(expected.rect);
    expectClose(actual.bounds.minX, rect.x, 0.03);
    expectClose(actual.bounds.maxX, rect.x + rect.width, 0.03);
    expectClose(actual.bounds.minY, rect.y, 0.03);
    expectClose(actual.bounds.maxY, rect.y + rect.height, 0.03);
    expect(actual.paint).toBe(expected.fill ? 'fill' : 'stroke');
    if (expected.fill) {
      expectColor(actual.fillColor, expected.fill);
    }
    if (expected.stroke) {
      expectColor(actual.strokeColor, expected.stroke);
      expectClose(
        actual.lineWidthPt,
        transform.toPdfLength(expected.strokeWidth ?? 0),
        0.02,
      );
    }
    return;
  }

  if (expected.kind === 'line') {
    expect(actual.paint).toBe('stroke');
    expectColor(actual.strokeColor, expected.color);
    expectClose(
      actual.lineWidthPt,
      transform.toPdfLength(expected.thickness),
      0.02,
    );
    const start = transform.toPdfPoint(expected.start);
    const end = transform.toPdfPoint(expected.end);
    expectCommands(
      actual.commands.filter((command) => command.type !== 'Z'),
      [
        { type: 'M', points: [start.x, start.y] },
        { type: 'L', points: [end.x, end.y] },
      ],
    );
    return;
  }

  if (expected.kind === 'path') {
    const pathOperation = expected as ThemePathOperation;
    const expectedCommands = transformPathCommands(
      pathOperation.commands,
      transform,
    );
    expectCommands(actual.commands, expectedCommands);
    const expectedPaint =
      pathOperation.fill && pathOperation.stroke
        ? 'both'
        : pathOperation.fill
          ? 'fill'
          : 'stroke';
    expect(actual.paint).toBe(expectedPaint);
    if (pathOperation.fill) {
      expectColor(actual.fillColor, pathOperation.fill);
    }
    if (pathOperation.stroke) {
      expectColor(actual.strokeColor, pathOperation.stroke);
      expectClose(
        actual.lineWidthPt,
        transform.toPdfLength(pathOperation.strokeWidth ?? 0),
        0.02,
      );
    }
    return;
  }

  throw new Error('Unhandled theme operation in PDF comparison.');
}

function findCreditAnnotation(document: PDFDocument, pageIndex: number) {
  const page = document.getPages()[pageIndex]!;
  const annotations = page.node.Annots();
  expect(annotations?.size()).toBe(1);
  const annotation = annotations!.lookup(0, PDFDict);
  expect(annotation.get(PDFName.of('Subtype'))?.toString()).toBe('/Link');
  const rect = annotation
    .lookup(PDFName.of('Rect'), PDFArray)
    .asArray()
    .map((value) => (value as PDFNumber).asNumber());
  const action = annotation.lookup(PDFName.of('A'), PDFDict);
  expect(action.get(PDFName.of('S'))?.toString()).toBe('/URI');
  const url = action.lookup(PDFName.of('URI'), PDFString).decodeText();
  return { rect, url };
}

function expectEmbeddedThemedFonts(document: PDFDocument) {
  for (const pageIndex of [0, 1]) {
    const page = document.getPages()[pageIndex]!;
    const fontDict = page.node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
    expect(fontDict).toBeDefined();
    let hasSemibold = false;
    let hasBold = false;
    let hasHelvetica = false;

    for (const value of fontDict!.values()) {
      const fontObject = document.context.lookup(value, PDFDict);
      const baseFont = fontObject.get(PDFName.of('BaseFont'))?.toString() ?? '';
      const hasToUnicode = fontObject.has(PDFName.of('ToUnicode'));

      if (baseFont.includes('Fredoka-SemiBold')) {
        hasSemibold = true;
        expect(hasToUnicode).toBe(true);
        expect(fontObject.get(PDFName.of('Encoding'))?.toString()).toBe(
          '/Identity-H',
        );
      } else if (baseFont.includes('Fredoka-Bold')) {
        hasBold = true;
        expect(hasToUnicode).toBe(true);
        expect(fontObject.get(PDFName.of('Encoding'))?.toString()).toBe(
          '/Identity-H',
        );
      } else if (baseFont.includes('Helvetica')) {
        hasHelvetica = true;
      }
    }

    expect(hasSemibold).toBe(true);
    expect(hasBold).toBe(true);
    expect(hasHelvetica).toBe(true);
  }
}

describe('Misterio themed PDF rendering', () => {
  it('renders both sides from the shared plan with selectable Fredoka text, accents, motifs, title flags and cut marks', async () => {
    const fixture = makeFixture(
      (index) => (index === 1 ? { width: 200, height: 400 } : {}),
      (index) => {
        if (index === 0) {
          return {
            name: 'José Peña',
            focalPoint: { x: 0.2, y: 0.65 },
            zoom: 0.2,
          };
        }
        if (index === 1) {
          return { name: 'Pingüino' };
        }
        if (index === 2) {
          return { name: 'Mariposa azul', zoom: 2.5 };
        }
        return {};
      },
    );
    const slots = swapSlots(fixture.slots, 0, 1);
    const renderer = makeRenderer();
    const bytes = await createSheetPdf({
      slots,
      characters: fixture.characters,
      images: fixture.images,
      theme: MISTERIO_SHEET_THEME,
      themeFonts: THEME_FONTS,
      renderImage: renderer.renderImage,
      includeCutMarks: true,
      title: '  Mi colección  ',
    });

    expect(renderer.calls).toHaveLength(48);
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(2);
    expectEmbeddedThemedFonts(document);

    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );

    for (const [pageIndex, side] of (['blue', 'red'] as const).entries()) {
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
        main: slots,
      });
      const plan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
        characters: fixture.characters,
        images: fixture.images,
        includeCutMarks: true,
        includeTitleBar: true,
        colorGridLines: true,
        title: '  Mi colección  ',
        cropTargets: GUESSBOARD_CROP_TARGETS,
      });
      const fonts = buildFontDecodeMap(document, pageIndex);
      const operations = parsePdfOperations(
        getPageContent(document, pageIndex),
        fonts,
      );

      expectPdfMatchesPlan(operations, plan, transform);

      const texts = operations.filter(
        (operation): operation is ParsedTextOperation =>
          operation.kind === 'text',
      );
      expect(texts).toHaveLength(50);
      expect(texts.filter((text) => text.text === 'José Peña')).toHaveLength(2);
      expect(texts.filter((text) => text.text === 'Pingüino')).toHaveLength(2);
      expect(
        texts.filter((text) => text.text === 'Mariposa azul'),
      ).toHaveLength(2);
      expect(texts.filter((text) => text.font === 'fredoka-bold')).toHaveLength(
        1,
      );
      expect(texts.filter((text) => text.font === 'helvetica')).toHaveLength(1);
      expect(texts.find((text) => text.font === 'helvetica')!.text).toBe(
        createSheetCreditText(),
      );
      expect(texts.some((text) => text.text.includes('😀'))).toBe(false);

      const images = operations.filter(
        (operation): operation is ParsedImageOperation =>
          operation.kind === 'image',
      );
      expect(images).toHaveLength(48);
      expect(new Set(images.map((image) => `${image.x}|${image.y}`)).size).toBe(
        48,
      );
      const firstSecretCharacter = scene.secret.cells[0]!.characterId!;
      const expectedSecretFrame = transform.toPdfRect(
        scene.secret.cells[0]!.image,
      );
      const secretImage = images[24]!;
      expectClose(secretImage.x, expectedSecretFrame.x, 0.02);
      expectClose(secretImage.y, expectedSecretFrame.y, 0.02);
      const firstSecretTask = renderer.calls.find(
        (call) =>
          call.task.characterId === firstSecretCharacter &&
          call.task.shape === 'secret',
      )!;
      expect(firstSecretTask.task.cropRect).toEqual(
        calculateFraming(
          {
            width:
              fixture.images[fixture.characters[firstSecretCharacter]!.imageId]!
                .width,
            height:
              fixture.images[fixture.characters[firstSecretCharacter]!.imageId]!
                .height,
          },
          GUESSBOARD_CROP_TARGETS,
          {
            focalPoint: fixture.characters[firstSecretCharacter]!.focalPoint,
            zoom: fixture.characters[firstSecretCharacter]!.zoom,
          },
        ).secret,
      );

      const lines = operations.filter(
        (operation): operation is ParsedPathOperation =>
          operation.kind === 'path' &&
          operation.commands.length === 2 &&
          operation.commands[0]!.type === 'M' &&
          operation.commands[1]!.type === 'L',
      );
      expect(lines.length).toBe(2 * 15 + 2 + 8);
      const cutMarks = lines.slice(-8);
      for (const cutMark of cutMarks) {
        for (const point of [
          cutMark.commands[0]!.points,
          cutMark.commands[1]!.points,
        ]) {
          const x = point[0]! / (72 / 25.4) - transform.offsetX;
          const y = 210 - transform.offsetY - point[1]! / (72 / 25.4);
          const insideSheet = x >= 0 && x <= 271 && y >= 0 && y <= 192;
          expect(insideSheet).toBe(false);
        }
      }

      const credit = plan.operations.find(
        (operation) =>
          operation.kind === 'text' && operation.role === 'credit-text',
      )!;
      expect(credit.kind).toBe('text');
      if (credit.kind === 'text') {
        const annotation = findCreditAnnotation(document, pageIndex);
        const rect = transform.toPdfRect(credit.linkRect!);
        expectClose(annotation.rect[0]!, rect.x, 0.02);
        expectClose(annotation.rect[1]!, rect.y, 0.02);
        expectClose(annotation.rect[2]!, rect.x + rect.width, 0.02);
        expectClose(annotation.rect[3]!, rect.y + rect.height, 0.02);
        expect(annotation.url).toBe('https://solmos.dev');
      }
    }

    const lowResolutionTask = renderer.calls.find(
      (call) =>
        call.task.characterId === 'character-02' && call.task.shape === 'main',
    )!;
    expect(lowResolutionTask.task.outputPixels).toEqual({
      width: 200,
      height: 182,
    });
    const zoomedOutTask = renderer.calls.find(
      (call) =>
        call.task.characterId === 'character-01' && call.task.shape === 'main',
    )!;
    expect(zoomedOutTask.task.cropRect.x).toBeLessThan(0);
    expect(zoomedOutTask.task.outputPixels).toEqual({
      width: 301,
      height: 274,
    });
  }, 30_000);

  it('honors title and grid flags with black borders and no title on both pages while keeping the color tab when enabled', async () => {
    const fixture = makeFixture();
    const renderer = makeRenderer();
    const bytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      theme: MISTERIO_SHEET_THEME,
      themeFonts: THEME_FONTS,
      renderImage: renderer.renderImage,
      colorGridLines: false,
      includeTitleBar: true,
      title: 'GuessBoard',
    });
    const document = await PDFDocument.load(bytes);
    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const plan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
      colorGridLines: false,
      includeTitleBar: true,
      title: 'GuessBoard',
    });
    const operations = parsePdfOperations(
      getPageContent(document, 0),
      buildFontDecodeMap(document, 0),
    );
    expectPdfMatchesPlan(operations, plan, transform);

    const frame = operations.find(
      (operation) => operation.kind === 'path' && operation.paint === 'both',
    )!;
    expect(frame.kind).toBe('path');
    if (frame.kind === 'path') {
      expectColor(frame.strokeColor!, { r: 0, g: 0, b: 0 });
    }
    const title = plan.operations.find(
      (operation) => operation.role === 'title-text',
    )!;
    expect(title.kind).toBe('text');

    const hiddenTitleRenderer = makeRenderer();
    const hiddenTitleBytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      theme: MISTERIO_SHEET_THEME,
      themeFonts: THEME_FONTS,
      renderImage: hiddenTitleRenderer.renderImage,
      includeTitleBar: false,
      title: '   ',
    });
    const hiddenTitleDocument = await PDFDocument.load(hiddenTitleBytes);
    const hiddenPlan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
      includeTitleBar: false,
      title: '   ',
    });
    const hiddenOperations = parsePdfOperations(
      getPageContent(hiddenTitleDocument, 0),
      buildFontDecodeMap(hiddenTitleDocument, 0),
    );
    expectPdfMatchesPlan(hiddenOperations, hiddenPlan, transform);
    expect(
      hiddenOperations.filter((operation) => operation.kind === 'text'),
    ).toHaveLength(49);
    expect(
      hiddenOperations.some(
        (operation) =>
          operation.kind === 'text' &&
          operation.text === createSheetCreditText(),
      ),
    ).toBe(true);
  }, 30_000);

  it('rejects invalid names and invalid visible titles before rendering images', async () => {
    const fixture = makeFixture(undefined, (index) =>
      index === 0 ? { name: 'Alejandra Maximiliana de la Fuente' } : {},
    );
    const renderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: MISTERIO_SHEET_THEME,
        themeFonts: THEME_FONTS,
        renderImage: renderer.renderImage,
      }),
    ).rejects.toBeInstanceOf(SheetExportNotReadyError);
    expect(renderer.renderImage).not.toHaveBeenCalled();

    const valid = makeFixture();
    const titleRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: valid.slots,
        characters: valid.characters,
        images: valid.images,
        theme: MISTERIO_SHEET_THEME,
        themeFonts: THEME_FONTS,
        renderImage: titleRenderer.renderImage,
        title: '   ',
      }),
    ).rejects.toBeInstanceOf(SheetTitleNotReadyError);
    expect(titleRenderer.renderImage).not.toHaveBeenCalled();
  });

  it('fails before rendering when theme fonts are missing, invalid or unavailable', async () => {
    const fixture = makeFixture();
    const missingRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: MISTERIO_SHEET_THEME,
        themeFonts: {
          'fredoka-semibold': THEME_FONTS['fredoka-semibold'],
        },
        renderImage: missingRenderer.renderImage,
      }),
    ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
    expect(missingRenderer.renderImage).not.toHaveBeenCalled();

    const invalidRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: MISTERIO_SHEET_THEME,
        themeFonts: {
          'fredoka-semibold': THEME_FONTS['fredoka-semibold'],
          'fredoka-bold': new Uint8Array([
            1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
          ]),
        },
        renderImage: invalidRenderer.renderImage,
      }),
    ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
    expect(invalidRenderer.renderImage).not.toHaveBeenCalled();

    const loaderRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: MISTERIO_SHEET_THEME,
        loadThemeFonts: async () => {
          throw new Error('offline');
        },
        renderImage: loaderRenderer.renderImage,
      }),
    ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
    expect(loaderRenderer.renderImage).not.toHaveBeenCalled();

    const defaultLoaderRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: MISTERIO_SHEET_THEME,
        renderImage: defaultLoaderRenderer.renderImage,
      }),
    ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
    expect(defaultLoaderRenderer.renderImage).not.toHaveBeenCalled();
  });

  it('rejects unsupported theme revisions and keeps explicit Sin tema on the legacy renderer', async () => {
    const fixture = makeFixture();
    const invalidRenderer = makeRenderer();
    await expect(
      createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: { id: 'mystery', revision: 2 },
        themeFonts: THEME_FONTS,
        renderImage: invalidRenderer.renderImage,
      }),
    ).rejects.toThrow('Esta versión no reconoce el tema del proyecto.');
    expect(invalidRenderer.renderImage).not.toHaveBeenCalled();

    const defaultRenderer = makeRenderer();
    const explicitRenderer = makeRenderer();
    const defaultBytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      renderImage: defaultRenderer.renderImage,
    });
    const explicitBytes = await createSheetPdf({
      slots: fixture.slots,
      characters: fixture.characters,
      images: fixture.images,
      theme: { id: 'none', revision: 1 },
      renderImage: explicitRenderer.renderImage,
    });
    const defaultDocument = await PDFDocument.load(defaultBytes);
    const explicitDocument = await PDFDocument.load(explicitBytes);
    expect(defaultRenderer.calls).toHaveLength(48);
    expect(explicitRenderer.calls).toHaveLength(48);

    for (const document of [defaultDocument, explicitDocument]) {
      const page = document.getPages()[0]!;
      const fontDict = page.node
        .Resources()
        ?.lookup(PDFName.of('Font'), PDFDict);
      expect(fontDict).toBeDefined();
      const baseFonts = Array.from(fontDict!.values()).map((value) =>
        document.context
          .lookup(value, PDFDict)
          .get(PDFName.of('BaseFont'))
          ?.toString(),
      );
      expect(baseFonts).toContain('/Helvetica');
      expect(baseFonts.some((font) => font?.includes('Fredoka'))).toBe(false);
    }
  }, 30_000);
});

function getPageFontInfo(document: PDFDocument, pageIndex: number) {
  const page = document.getPages()[pageIndex]!;
  const fontDict = page.node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
  expect(fontDict).toBeDefined();
  const entries = new Map<
    string,
    {
      baseName: string;
      hasToUnicode: boolean;
      encoding: string | undefined;
    }
  >();
  const postscriptNames = Object.values(THEME_FONT_FACES).map(
    (face) => face.postscriptName,
  );

  for (const value of fontDict!.values()) {
    const fontObject = document.context.lookup(value, PDFDict);
    const rawBaseName =
      fontObject.get(PDFName.of('BaseFont'))?.toString() ?? '';
    const stripped = rawBaseName.replace(/^\//, '').replace(/^[A-Z]{6}\+/, '');
    const baseName = stripped.includes('Helvetica')
      ? 'Helvetica'
      : (postscriptNames.find((name) => stripped.startsWith(name)) ?? stripped);

    if (!entries.has(baseName)) {
      entries.set(baseName, {
        baseName,
        hasToUnicode: fontObject.has(PDFName.of('ToUnicode')),
        encoding: fontObject.get(PDFName.of('Encoding'))?.toString(),
      });
    }
  }

  return [...entries.values()];
}

function expectEmbeddedThemeFonts(
  document: PDFDocument,
  theme: ThemedSheetThemeDefinition,
  includeTitle = true,
) {
  const themedFontIds = includeTitle
    ? getRequiredThemeFontIds(theme)
    : [theme.nameFont];
  const expectedNames = [
    'Helvetica',
    ...themedFontIds.map((fontId) => THEME_FONT_FACES[fontId].postscriptName),
  ].sort();

  for (const pageIndex of [0, 1]) {
    const entries = getPageFontInfo(document, pageIndex);
    expect(entries.map((entry) => entry.baseName).sort()).toEqual(
      expectedNames,
    );

    for (const entry of entries) {
      if (entry.baseName === 'Helvetica') {
        continue;
      }

      expect(entry.hasToUnicode).toBe(true);
      expect(entry.encoding).toBe('/Identity-H');
    }
  }
}

describe('complete themed PDF catalog', () => {
  it('renders both sides for every theme with matching plans, selectable text, accents, cut marks and only the selected faces', async () => {
    const fixture = makeFixture(
      (index) => (index === 1 ? { width: 200, height: 400 } : {}),
      (index) => {
        if (index === 0) {
          return {
            name: 'José Peña',
            focalPoint: { x: 0.2, y: 0.65 },
            zoom: 0.2,
          };
        }
        if (index === 1) {
          return { name: 'Pingüino' };
        }
        if (index === 2) {
          return { name: 'Mariposa azul', zoom: 2.5 };
        }
        if (index === 3) {
          return { name: 'Órbita' };
        }
        return {};
      },
    );
    const slots = swapSlots(fixture.slots, 0, 1);

    for (const theme of THEMED_SHEET_THEMES) {
      const renderer = makeRenderer();
      const selection = { id: theme.id, revision: 1 };
      const bytes = await createSheetPdf({
        slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: selection,
        themeFonts: THEME_FONTS,
        renderImage: renderer.renderImage,
        includeCutMarks: true,
        title: '  Mi colección  ',
      });

      expect(renderer.calls).toHaveLength(48);
      const document = await PDFDocument.load(bytes);
      expect(document.getPageCount()).toBe(2);
      expectEmbeddedThemeFonts(document, theme);

      const transform = createPdfTransform(
        GUESSBOARD_TEMPLATE.sheet,
        A4_LANDSCAPE,
      );

      for (const [pageIndex, side] of (['blue', 'red'] as const).entries()) {
        const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
          main: slots,
        });
        const plan = buildThemedSheetPlan(scene, theme, {
          characters: fixture.characters,
          images: fixture.images,
          includeCutMarks: true,
          includeTitleBar: true,
          colorGridLines: true,
          title: '  Mi colección  ',
          cropTargets: GUESSBOARD_CROP_TARGETS,
        });
        const fonts = buildFontDecodeMap(document, pageIndex);
        const operations = parsePdfOperations(
          getPageContent(document, pageIndex),
          fonts,
        );
        expectPdfMatchesPlan(operations, plan, transform);

        const texts = operations.filter(
          (operation): operation is ParsedTextOperation =>
            operation.kind === 'text',
        );
        expect(texts).toHaveLength(50);
        for (const name of [
          'José Peña',
          'Pingüino',
          'Mariposa azul',
          'Órbita',
        ]) {
          expect(
            texts.filter((text) => text.text === name),
            `${theme.id} ${side} ${name}`,
          ).toHaveLength(2);
        }
        expect(
          texts.filter((text) => text.font === theme.nameFont),
        ).toHaveLength(48);
        expect(
          texts.filter((text) => text.font === theme.titleFont),
        ).toHaveLength(1);
        const creditText = texts.filter((text) => text.font === 'helvetica');
        expect(creditText).toHaveLength(1);
        expect(creditText[0]!.text).toBe(createSheetCreditText());
        expect(texts.some((text) => text.text.includes('😀'))).toBe(false);

        const images = operations.filter(
          (operation): operation is ParsedImageOperation =>
            operation.kind === 'image',
        );
        expect(images).toHaveLength(48);
        expect(
          new Set(images.map((image) => `${image.x}|${image.y}`)).size,
        ).toBe(48);
        const firstSecretCharacter = scene.secret.cells[0]!.characterId!;
        const expectedSecretFrame = transform.toPdfRect(
          scene.secret.cells[0]!.image,
        );
        expectClose(images[24]!.x, expectedSecretFrame.x, 0.02);
        expectClose(images[24]!.y, expectedSecretFrame.y, 0.02);

        const credit = plan.operations.find(
          (operation) =>
            operation.kind === 'text' && operation.role === 'credit-text',
        )!;
        expect(credit.kind).toBe('text');
        if (credit.kind === 'text') {
          const annotation = findCreditAnnotation(document, pageIndex);
          const rect = transform.toPdfRect(credit.linkRect!);
          expectClose(annotation.rect[0]!, rect.x, 0.02);
          expectClose(annotation.rect[1]!, rect.y, 0.02);
          expectClose(annotation.rect[2]!, rect.x + rect.width, 0.02);
          expectClose(annotation.rect[3]!, rect.y + rect.height, 0.02);
          expect(annotation.url).toBe('https://solmos.dev');
        }

        const lines = operations.filter(
          (operation): operation is ParsedPathOperation =>
            operation.kind === 'path' &&
            operation.commands.length === 2 &&
            operation.commands[0]!.type === 'M' &&
            operation.commands[1]!.type === 'L',
        );
        const cutMarks = lines.slice(-8);
        expect(cutMarks).toHaveLength(8);
        for (const cutMark of cutMarks) {
          for (const point of [
            cutMark.commands[0]!.points,
            cutMark.commands[1]!.points,
          ]) {
            const x = point[0]! / (72 / 25.4) - transform.offsetX;
            const y = 210 - transform.offsetY - point[1]! / (72 / 25.4);
            const insideSheet = x >= 0 && x <= 271 && y >= 0 && y <= 192;
            expect(insideSheet).toBe(false);
          }
        }
        const lowResolutionTask = renderer.calls.find(
          (call) =>
            call.task.characterId === 'character-02' &&
            call.task.shape === 'main',
        )!;
        expect(lowResolutionTask.task.outputPixels).toEqual({
          width: 200,
          height: 182,
        });
        const zoomedOutTask = renderer.calls.find(
          (call) =>
            call.task.characterId === 'character-01' &&
            call.task.shape === 'main',
        )!;
        expect(zoomedOutTask.task.cropRect.x).toBeLessThan(0);
        expect(zoomedOutTask.task.outputPixels).toEqual({
          width: 301,
          height: 274,
        });
        expect(firstSecretCharacter).toBeTruthy();
      }
    }
  }, 120_000);

  it('honors black borders and hidden titles in every theme while keeping the tab and opaque backings', async () => {
    const fixture = makeFixture();

    for (const theme of THEMED_SHEET_THEMES) {
      const renderer = makeRenderer();
      const selection = { id: theme.id, revision: 1 };
      const bytes = await createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: selection,
        themeFonts: THEME_FONTS,
        renderImage: renderer.renderImage,
        colorGridLines: false,
        includeTitleBar: false,
        title: '   ',
      });
      expect(renderer.calls).toHaveLength(48);
      const document = await PDFDocument.load(bytes);
      expectEmbeddedThemeFonts(document, theme, false);
      const transform = createPdfTransform(
        GUESSBOARD_TEMPLATE.sheet,
        A4_LANDSCAPE,
      );

      for (const [pageIndex, side] of (['blue', 'red'] as const).entries()) {
        const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
          main: fixture.slots,
        });
        const plan = buildThemedSheetPlan(scene, theme, {
          characters: fixture.characters,
          images: fixture.images,
          colorGridLines: false,
          includeTitleBar: false,
          title: '   ',
          cropTargets: GUESSBOARD_CROP_TARGETS,
        });
        const operations = parsePdfOperations(
          getPageContent(document, pageIndex),
          buildFontDecodeMap(document, pageIndex),
        );
        expectPdfMatchesPlan(operations, plan, transform);
        const texts = operations.filter(
          (operation): operation is ParsedTextOperation =>
            operation.kind === 'text',
        );
        expect(texts).toHaveLength(49);
        expect(
          texts.some((text) => text.text === createSheetCreditText()),
        ).toBe(true);
        const mainFrameIndex = plan.operations.findIndex(
          (operation) => operation.role === 'main-frame',
        );
        const mainFrameOperation = operations[mainFrameIndex]!;
        expect(mainFrameOperation.kind).toBe('path');
        if (mainFrameOperation.kind === 'path') {
          if (theme.id === 'galaxy') {
            expectColor(mainFrameOperation.fillColor!, { r: 0, g: 0, b: 0 });
          } else {
            expectColor(mainFrameOperation.strokeColor!, { r: 0, g: 0, b: 0 });
          }
        }
      }
    }
  }, 120_000);

  it('rejects missing, invalid or unavailable selected faces for every theme before rendering images', async () => {
    const fixture = makeFixture();

    for (const theme of THEMED_SHEET_THEMES) {
      const requiredFonts = getRequiredThemeFontIds(theme);
      const selection = { id: theme.id, revision: 1 };
      const [nameFont, titleFont] = requiredFonts;

      const missingRenderer = makeRenderer();
      await expect(
        createSheetPdf({
          slots: fixture.slots,
          characters: fixture.characters,
          images: fixture.images,
          theme: selection,
          themeFonts: {
            [nameFont!]: THEME_FONTS[nameFont!],
          },
          renderImage: missingRenderer.renderImage,
        }),
      ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
      expect(missingRenderer.renderImage).not.toHaveBeenCalled();

      const invalidRenderer = makeRenderer();
      await expect(
        createSheetPdf({
          slots: fixture.slots,
          characters: fixture.characters,
          images: fixture.images,
          theme: selection,
          themeFonts: {
            [nameFont!]: new Uint8Array([
              1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
            ]),
            [titleFont!]: THEME_FONTS[titleFont!],
          },
          renderImage: invalidRenderer.renderImage,
        }),
      ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
      expect(invalidRenderer.renderImage).not.toHaveBeenCalled();

      const loaderRenderer = makeRenderer();
      await expect(
        createSheetPdf({
          slots: fixture.slots,
          characters: fixture.characters,
          images: fixture.images,
          theme: selection,
          loadThemeFonts: async () => {
            throw new Error('offline');
          },
          renderImage: loaderRenderer.renderImage,
        }),
      ).rejects.toBeInstanceOf(ThemeFontUnavailableError);
      expect(loaderRenderer.renderImage).not.toHaveBeenCalled();

      const loadedThemes: string[] = [];
      const loadedRenderer = makeRenderer();
      const bytes = await createSheetPdf({
        slots: fixture.slots,
        characters: fixture.characters,
        images: fixture.images,
        theme: selection,
        loadThemeFonts: async (requestedTheme) => {
          loadedThemes.push(requestedTheme.id);
          const assets: ThemeFontAssets = {};
          for (const fontId of getRequiredThemeFontIds(requestedTheme)) {
            assets[fontId] = THEME_FONTS[fontId];
          }
          return assets;
        },
        renderImage: loadedRenderer.renderImage,
      });
      expect(loadedThemes).toEqual([theme.id]);
      expect(loadedRenderer.calls).toHaveLength(48);
      const document = await PDFDocument.load(bytes);
      expectEmbeddedThemeFonts(document, theme);

      await expect(
        createSheetPdf({
          slots: fixture.slots,
          characters: fixture.characters,
          images: fixture.images,
          theme: { id: theme.id, revision: 2 },
          themeFonts: THEME_FONTS,
          renderImage: makeRenderer().renderImage,
        }),
      ).rejects.toThrow('Esta versión no reconoce el tema del proyecto.');
    }
  }, 60_000);
});
