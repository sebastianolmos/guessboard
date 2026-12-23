import { describe, expect, it } from 'vitest';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from './crop';
import { evaluateNameFit, layoutLabelText } from './nameFit';
import { A4_LANDSCAPE, createPdfTransform } from './pdfTransform';
import { createSheetScene } from './scene';
import { createMainSlots, swapSlots } from './session';
import {
  CUT_MARK_GAP_MM,
  CUT_MARK_LENGTH_MM,
  CUT_MARK_THICKNESS_MM,
  SHEET_BORDER_THICKNESS_MM,
  SHEET_CELL_BORDER_THICKNESS_MM,
  SHEET_EXPORT_SIDES,
  buildCutMarkSegments,
  buildSheetDrawing,
  collectSheetExportTasks,
  deriveExportPixelSize,
  type SheetImageOperation,
  type SheetLabelOperation,
  type SheetLineOperation,
} from './sheetDrawing';
import type { CharacterRecord, ImageRecord } from './session';
import { GUESSBOARD_TEMPLATE } from './template';

const EPS = 0.0001;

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
      original: new Blob([`imagen-${suffix}`], { type: 'image/jpeg' }),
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

describe('export pixel size', () => {
  it('uses 300 DPI targets for high resolution crops and never upscales low resolution ones', () => {
    expect(
      deriveExportPixelSize(
        { x: 0, y: 0, width: 900, height: 818 },
        { width: 301, height: 274 },
      ),
    ).toEqual({
      width: 301,
      height: 274,
    });
    expect(
      deriveExportPixelSize(
        { x: 0, y: 0, width: 200, height: 182 },
        { width: 301, height: 274 },
      ),
    ).toEqual({
      width: 200,
      height: 182,
    });
    expect(
      deriveExportPixelSize(
        { x: 0, y: 0, width: 120.4, height: 109.5 },
        { width: 301, height: 274 },
      ),
    ).toEqual({
      width: 120,
      height: 110,
    });
    expect(
      deriveExportPixelSize(
        { x: 0, y: 0, width: 0, height: 0 },
        { width: 244, height: 239 },
      ),
    ).toEqual({
      width: 244,
      height: 239,
    });
  });
});

describe('sheet export tasks', () => {
  it('derives 48 unique tasks from main slot order using calculated crops and template targets', () => {
    const fixture = makeFixture();
    const tasks = collectSheetExportTasks(
      GUESSBOARD_TEMPLATE,
      fixture.slots,
      fixture.characters,
      fixture.images,
    );

    expect(tasks).toHaveLength(48);
    expect(new Set(tasks.map((task) => task.key)).size).toBe(48);
    expect(tasks.map((task) => task.key)).toEqual(
      fixture.slots.flatMap((characterId) => [
        `${characterId}:main`,
        `${characterId}:secret`,
      ]),
    );

    for (const [index, task] of tasks.entries()) {
      const character = fixture.characters[task.characterId]!;
      const image = fixture.images[character.imageId]!;
      const framing = calculateFraming(
        { width: image.width, height: image.height },
        GUESSBOARD_CROP_TARGETS,
        { focalPoint: character.focalPoint, zoom: character.zoom },
      );

      expect(task.shape).toBe(index % 2 === 0 ? 'main' : 'secret');
      expect(task.imageId).toBe(image.id);
      expect(task.sourceWidth).toBe(image.width);
      expect(task.sourceHeight).toBe(image.height);
      expect(task.cropRect).toEqual(framing[task.shape]);
      expect(task.targetPixels).toEqual(
        GUESSBOARD_CROP_TARGETS[task.shape].requiredPixels,
      );
      expect(task.outputPixels).toEqual(task.targetPixels);
    }

    expect(tasks[0]!.targetPixels).toEqual({ width: 301, height: 274 });
    expect(tasks[1]!.targetPixels).toEqual({ width: 244, height: 239 });
  });

  it('ignores duplicates and missing entries and reflects framing changes', () => {
    const fixture = makeFixture(
      (index) => (index === 0 ? { width: 200, height: 400 } : {}),
      (index) =>
        index === 0 ? { focalPoint: { x: 0.2, y: 0.7 }, zoom: 0.2 } : {},
    );
    const slots = [
      fixture.slots[1]!,
      fixture.slots[0]!,
      fixture.slots[1]!,
      'missing-character',
    ];
    const tasks = collectSheetExportTasks(
      GUESSBOARD_TEMPLATE,
      slots,
      fixture.characters,
      fixture.images,
    );

    expect(tasks).toHaveLength(4);
    expect(tasks.map((task) => task.characterId)).toEqual([
      'character-02',
      'character-02',
      'character-01',
      'character-01',
    ]);
    const lowResolutionTask = tasks.find(
      (task) => task.characterId === 'character-01' && task.shape === 'main',
    )!;
    expect(lowResolutionTask.sourceWidth).toBe(200);
    expect(lowResolutionTask.cropRect.width).toBeGreaterThan(200);
    expect(lowResolutionTask.cropRect.x).toBeLessThan(0);
    expect(lowResolutionTask.outputPixels).toEqual({ width: 301, height: 274 });
  });

  it('keeps low resolution crops below the target without upscaling them', () => {
    const fixture = makeFixture(() => ({ width: 200, height: 400 }));
    const tasks = collectSheetExportTasks(
      GUESSBOARD_TEMPLATE,
      fixture.slots.slice(0, 1),
      fixture.characters,
      fixture.images,
    );

    expect(tasks).toHaveLength(2);
    expect(tasks[0]!.targetPixels).toEqual({ width: 301, height: 274 });
    expect(tasks[0]!.outputPixels).toEqual({ width: 200, height: 182 });
    expect(tasks[1]!.targetPixels).toEqual({ width: 244, height: 239 });
    expect(tasks[1]!.outputPixels).toEqual({ width: 200, height: 195 });
  });
});

describe('final sheet drawing', () => {
  it('maps every main, secret, blue and red placement to the same preview geometry and labels', () => {
    const fixture = makeFixture(
      () => ({}),
      (index) => {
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
      },
    );
    const slots = swapSlots(fixture.slots, 0, 1);
    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );
    const pageOperations = SHEET_EXPORT_SIDES.map((side) => {
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
        main: slots,
      });
      return {
        scene,
        operations: buildSheetDrawing(scene, transform, {
          characters: fixture.characters,
          images: fixture.images,
        }),
      };
    });

    expect(SHEET_EXPORT_SIDES).toEqual(['blue', 'red']);

    for (const { scene, operations } of pageOperations) {
      const images = operations.filter(
        (operation): operation is SheetImageOperation =>
          operation.kind === 'image',
      );
      const labels = operations.filter(
        (operation): operation is SheetLabelOperation =>
          operation.kind === 'label',
      );
      const lines = operations.filter(
        (operation): operation is SheetLineOperation =>
          operation.kind === 'line',
      );
      const sheetRectangle = operations.find(
        (operation) => operation.kind === 'rectangle',
      );

      expect(images).toHaveLength(48);
      expect(labels).toHaveLength(48);
      expect(lines).toHaveLength(
        scene.main.borderSegments.length + scene.secret.borderSegments.length,
      );
      expect(sheetRectangle).toEqual({
        kind: 'rectangle',
        rect: transform.toPdfRect(scene.sheet),
        borderThickness: transform.toPdfLength(SHEET_BORDER_THICKNESS_MM),
        borderColor: { r: 0, g: 0, b: 0 },
      });

      for (const segment of [
        ...scene.main.borderSegments,
        ...scene.secret.borderSegments,
      ]) {
        const expected = {
          start: transform.toPdfPoint(segment.start),
          end: transform.toPdfPoint(segment.end),
          thickness: transform.toPdfLength(SHEET_CELL_BORDER_THICKNESS_MM),
        };
        expect(
          lines.some(
            (line) =>
              Math.abs(line.start.x - expected.start.x) <= EPS &&
              Math.abs(line.start.y - expected.start.y) <= EPS &&
              Math.abs(line.end.x - expected.end.x) <= EPS &&
              Math.abs(line.end.y - expected.end.y) <= EPS &&
              Math.abs(line.thickness - expected.thickness) <= EPS,
          ),
        ).toBe(true);
      }

      const cells = [...scene.main.cells, ...scene.secret.cells];

      for (const [index, cell] of cells.entries()) {
        const imageOperation = images[index]!;
        const labelOperation = labels[index]!;
        const characterId = cell.characterId!;
        const character = fixture.characters[characterId]!;
        const image = fixture.images[character.imageId]!;
        const framing = calculateFraming(
          { width: image.width, height: image.height },
          GUESSBOARD_CROP_TARGETS,
          { focalPoint: character.focalPoint, zoom: character.zoom },
        );
        const fit = evaluateNameFit(character.name)[cell.kind];
        const layout = layoutLabelText(fit, cell.label)!;

        expect(imageOperation.characterId).toBe(characterId);
        expect(imageOperation.shape).toBe(cell.kind);
        expect(imageOperation.mainPosition).toBe(cell.mainPosition);
        expect(imageOperation.cellIndex).toBe(cell.index);
        expect(imageOperation.key).toBe(`${characterId}:${cell.kind}`);
        expect(imageOperation.rect).toEqual(transform.toPdfRect(cell.image));
        expect(imageOperation.cropRect).toEqual(framing[cell.kind]);
        expect(imageOperation.targetPixels).toEqual(
          GUESSBOARD_CROP_TARGETS[cell.kind].requiredPixels,
        );
        expect(imageOperation.outputPixels).toEqual(
          imageOperation.targetPixels,
        );

        expect(labelOperation.characterId).toBe(characterId);
        expect(labelOperation.shape).toBe(cell.kind);
        expect(labelOperation.mainPosition).toBe(cell.mainPosition);
        expect(labelOperation.cellIndex).toBe(cell.index);
        expect(labelOperation.text).toBe(fit.text);
        expect(labelOperation.size).toBe(fit.fontSizePt);
        expectClose(
          labelOperation.center.x,
          transform.toPdfPoint({
            x: layout.centerX,
            y: layout.baselineY,
          }).x,
        );
        expectClose(
          labelOperation.center.y,
          transform.toPdfPoint({
            x: layout.centerX,
            y: layout.baselineY,
          }).y,
        );
      }

      const positionOneMain = images.find(
        (operation) =>
          operation.shape === 'main' && operation.mainPosition === 1,
      )!;
      const positionOneSecret = images.find(
        (operation) =>
          operation.shape === 'secret' && operation.mainPosition === 1,
      )!;
      expect(positionOneMain.characterId).toBe('character-02');
      expect(positionOneSecret.characterId).toBe('character-02');
      expect(
        labels.find(
          (operation) =>
            operation.shape === 'main' && operation.mainPosition === 1,
        )!.text,
      ).toBe('Müller');
      expect(
        labels.find(
          (operation) =>
            operation.shape === 'main' && operation.mainPosition === 2,
        )!.text,
      ).toBe('José Peña');

      for (const cell of cells) {
        const character = fixture.characters[cell.characterId!]!;
        expect(
          operations.filter(
            (operation) =>
              operation.kind === 'label' &&
              operation.characterId === character.id,
          ),
        ).toHaveLength(2);
      }
    }

    const blue = pageOperations[0]!;
    const red = pageOperations[1]!;
    const blueSecretFirst = blue.scene.secret.cells[0]!;
    const redSecretFirst = red.scene.secret.cells[0]!;
    expect(blueSecretFirst.mainPosition).toBe(21);
    expect(redSecretFirst.mainPosition).toBe(4);
    expect(blueSecretFirst.characterId).not.toBe(redSecretFirst.characterId);
    expect(
      blue.operations.find(
        (operation) =>
          operation.kind === 'image' &&
          operation.shape === 'secret' &&
          operation.cellIndex === 0,
      ),
    ).toMatchObject({ characterId: blueSecretFirst.characterId });
    expect(
      red.operations.find(
        (operation) =>
          operation.kind === 'image' &&
          operation.shape === 'secret' &&
          operation.cellIndex === 0,
      ),
    ).toMatchObject({ characterId: redSecretFirst.characterId });
  });

  it('adds eight cut marks only when requested and keeps them outside the sheet and inside the page', () => {
    const fixture = makeFixture();
    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const withoutMarks = buildSheetDrawing(scene, transform, {
      characters: fixture.characters,
      images: fixture.images,
    });
    const withMarks = buildSheetDrawing(scene, transform, {
      characters: fixture.characters,
      images: fixture.images,
      includeCutMarks: true,
    });
    const baseLineCount =
      scene.main.borderSegments.length + scene.secret.borderSegments.length;
    const linesWithoutMarks = withoutMarks.filter(
      (operation): operation is SheetLineOperation => operation.kind === 'line',
    );
    const linesWithMarks = withMarks.filter(
      (operation): operation is SheetLineOperation => operation.kind === 'line',
    );
    expect(linesWithoutMarks).toHaveLength(baseLineCount);
    expect(linesWithMarks).toHaveLength(baseLineCount + 8);

    const expectedSegments = buildCutMarkSegments(
      GUESSBOARD_TEMPLATE.sheet,
      CUT_MARK_GAP_MM,
      CUT_MARK_LENGTH_MM,
    );
    expect(expectedSegments).toHaveLength(8);
    expect(CUT_MARK_THICKNESS_MM).toBeLessThanOrEqual(0.2);

    const pageWidthMm = A4_LANDSCAPE.width;
    const pageHeightMm = A4_LANDSCAPE.height;

    for (const segment of expectedSegments) {
      const outside =
        segment.start.x < 0 ||
        segment.end.x < 0 ||
        segment.start.x > GUESSBOARD_TEMPLATE.sheet.width ||
        segment.end.x > GUESSBOARD_TEMPLATE.sheet.width ||
        segment.start.y < 0 ||
        segment.end.y < 0 ||
        segment.start.y > GUESSBOARD_TEMPLATE.sheet.height ||
        segment.end.y > GUESSBOARD_TEMPLATE.sheet.height;
      expect(outside).toBe(true);

      const expectedStart = transform.toPdfPoint(segment.start);
      const expectedEnd = transform.toPdfPoint(segment.end);
      expect(
        linesWithMarks.some(
          (line) =>
            Math.abs(line.start.x - expectedStart.x) <= EPS &&
            Math.abs(line.start.y - expectedStart.y) <= EPS &&
            Math.abs(line.end.x - expectedEnd.x) <= EPS &&
            Math.abs(line.end.y - expectedEnd.y) <= EPS &&
            Math.abs(
              line.thickness - transform.toPdfLength(CUT_MARK_THICKNESS_MM),
            ) <= EPS,
        ),
      ).toBe(true);
    }

    for (const line of linesWithMarks.slice(baseLineCount)) {
      for (const point of [line.start, line.end]) {
        const xMm = point.x / (72 / 25.4) - transform.offsetX;
        const yMm = pageHeightMm - transform.offsetY - point.y / (72 / 25.4);
        const withinSheet =
          xMm >= 0 &&
          xMm <= GUESSBOARD_TEMPLATE.sheet.width &&
          yMm >= 0 &&
          yMm <= GUESSBOARD_TEMPLATE.sheet.height;
        expect(withinSheet).toBe(false);
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(transform.toPdfLength(pageWidthMm));
        expect(point.y).toBeLessThanOrEqual(
          transform.toPdfLength(pageHeightMm),
        );
      }
    }
  });
});
