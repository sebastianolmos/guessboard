import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildCalibrationScene } from '../domain/calibration';
import {
  buildCalibrationDrawing,
  type LineDrawingOperation,
  type RectangleDrawingOperation,
} from '../domain/calibrationDrawing';
import {
  A4_LANDSCAPE,
  createPdfTransform,
  mmToPt,
} from '../domain/pdfTransform';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import { createCalibrationPdf } from './calibrationPdf';

const EPS = 0.0001;

function expectClose(actual: number, expected: number, tolerance = EPS) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

interface ParsedRect {
  x: number;
  y: number;
  width: number;
  height: number;
  widthStroke: number;
}

interface ParsedLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  dashed: boolean;
}

interface ParsedText {
  text: string;
  matrix: number[];
}

interface ParsedContent {
  rectangles: ParsedRect[];
  lines: ParsedLine[];
  circles: number;
  texts: ParsedText[];
}

async function extractContent(
  document: PDFDocument,
  page = document.getPages()[0]!,
): Promise<string> {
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

function parseContent(content: string): ParsedContent {
  const result: ParsedContent = {
    rectangles: [],
    lines: [],
    circles: 0,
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
    if (block.some((line) => line === 'BT')) {
      const matrixLine = block.find((line) => line.endsWith(' Tm'));
      const textLine = block.find((line) => line.endsWith(' Tj'));
      if (!matrixLine || !textLine) {
        throw new Error('Malformed text block in PDF content.');
      }
      const matrix = matrixLine.slice(0, -3).trim().split(/\s+/).map(Number);
      const hex = textLine.match(/^<([0-9a-f]+)> Tj$/i);
      if (!hex) {
        throw new Error('Unexpected text encoding in PDF content.');
      }
      const bytes = new Uint8Array(
        hex[1]!.match(/.{2}/g)!.map((pair) => Number.parseInt(pair, 16)),
      );
      result.texts.push({
        text: new TextDecoder().decode(bytes),
        matrix,
      });
      continue;
    }

    if (block.some((line) => line.endsWith(' c'))) {
      result.circles += 1;
      continue;
    }

    const widthLine = block.find((line) => /^[-\d.]+ w$/.test(line));

    if (!widthLine) {
      throw new Error('Malformed graphics block in PDF content.');
    }

    const widthStroke = Number(widthLine.split(' ')[0]);
    const cmLine = block.find((line) => line.endsWith(' cm'));

    if (cmLine) {
      const [a, b, c, d, x, y] = cmLine
        .slice(0, -3)
        .trim()
        .split(/\s+/)
        .map(Number);
      expect([a, b, c, d]).toEqual([1, 0, 0, 1]);

      const lineToPoints = block
        .filter((line) => line.endsWith(' l'))
        .map((line) => line.slice(0, -2).trim().split(/\s+/).map(Number));
      const height = lineToPoints[0]![1]!;
      const width = lineToPoints[1]![0]!;
      result.rectangles.push({
        x: x!,
        y: y!,
        width,
        height,
        widthStroke,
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

    result.lines.push({
      x1: start[0]!,
      y1: start[1]!,
      x2: end[0]!,
      y2: end[1]!,
      thickness: widthStroke,
      dashed: block.some((line) => /^\[.+\] 0 d$/.test(line)),
    });
  }

  return result;
}

describe('calibration PDF adapter', () => {
  it('reopens as one A4 landscape page with expected metadata', async () => {
    const bytes = await createCalibrationPdf();
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');

    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(1);
    expect(document.getTitle()).toBe('GuessBoard calibration');
    expect(document.getCreator()).toBe('GuessBoard');

    const page = document.getPages()[0]!;
    const size = page.getSize();
    const mediaBox = page.getMediaBox();

    expectClose(size.width, mmToPt(297), 0.01);
    expectClose(size.height, mmToPt(210), 0.01);
    expectClose(mediaBox.x, 0, 0.01);
    expectClose(mediaBox.y, 0, 0.01);
    expectClose(mediaBox.width, mmToPt(297), 0.01);
    expectClose(mediaBox.height, mmToPt(210), 0.01);
    expect(page.getRotation().angle).toBe(0);
  });

  it('serializes the expected drawing operations and coordinates', async () => {
    const bytes = await createCalibrationPdf();
    const document = await PDFDocument.load(bytes);
    const content = await extractContent(document);
    const parsed = parseContent(content);

    const scene = buildCalibrationScene(GUESSBOARD_TEMPLATE);
    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );
    const expectedOperations = buildCalibrationDrawing(scene, transform);
    const expectedLines = expectedOperations.filter(
      (operation): operation is LineDrawingOperation =>
        operation.kind === 'line',
    );
    const expectedRectangles = expectedOperations.filter(
      (operation): operation is RectangleDrawingOperation =>
        operation.kind === 'rectangle',
    );

    expect(parsed.lines).toHaveLength(expectedLines.length);
    expect(parsed.rectangles).toHaveLength(expectedRectangles.length);
    expect(parsed.circles).toBe(48);
    expect(parsed.texts).toHaveLength(50);

    for (const expected of expectedLines) {
      const matches = parsed.lines.filter(
        (line) =>
          Math.abs(line.x1 - expected.start.x) <= EPS &&
          Math.abs(line.y1 - expected.start.y) <= EPS &&
          Math.abs(line.x2 - expected.end.x) <= EPS &&
          Math.abs(line.y2 - expected.end.y) <= EPS &&
          Math.abs(line.thickness - expected.thickness) <= EPS &&
          line.dashed === (expected.dashArray !== undefined),
      );
      expect(matches).toHaveLength(1);
    }

    for (const expected of expectedRectangles) {
      const matches = parsed.rectangles.filter(
        (rect) =>
          Math.abs(rect.x - expected.rect.x) <= EPS &&
          Math.abs(rect.y - expected.rect.y) <= EPS &&
          Math.abs(rect.width - expected.rect.width) <= EPS &&
          Math.abs(rect.height - expected.rect.height) <= EPS &&
          Math.abs(rect.widthStroke - expected.borderThickness) <= EPS,
      );
      expect(matches).toHaveLength(1);
    }

    const sheetRect = parsed.rectangles.find(
      (rect) => Math.abs(rect.width - transform.toPdfLength(271)) <= EPS,
    );
    expect(sheetRect).toBeDefined();
    expectClose(sheetRect!.x, transform.toPdfLength(13));
    expectClose(sheetRect!.y, transform.toPdfLength(9));
    expectClose(sheetRect!.height, transform.toPdfLength(192));

    const spanLines = parsed.lines.filter(
      (line) =>
        Math.abs(
          Math.hypot(line.x2 - line.x1, line.y2 - line.y1) - mmToPt(100),
        ) <= EPS,
    );
    expect(spanLines).toHaveLength(2);

    const spanTexts = parsed.texts.filter((text) => text.text === '100 mm');
    expect(spanTexts).toHaveLength(2);
    expect(
      spanTexts.some(
        (text) =>
          Math.abs(text.matrix[1]!) > 0.9 && Math.abs(text.matrix[2]!) > 0.9,
      ),
    ).toBe(true);

    const cellTexts = parsed.texts.filter((text) => text.text !== '100 mm');
    expect(
      [...new Set(cellTexts.map((text) => text.text))].sort(
        (a, b) => Number(a) - Number(b),
      ),
    ).toEqual(Array.from({ length: 24 }, (_, index) => String(index + 1)));
    for (let number = 1; number <= 24; number += 1) {
      expect(
        cellTexts.filter((text) => text.text === String(number)),
      ).toHaveLength(2);
    }
  });
});
