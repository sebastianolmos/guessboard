import { describe, expect, it } from 'vitest';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from './crop';
import { evaluateNameFit, findMissingGlyphs, layoutLabelText } from './nameFit';
import { measureThemedText } from './printFonts';
import { A4_LANDSCAPE, createPdfTransform } from './pdfTransform';
import { deriveReadiness } from './readiness';
import { createSheetScene } from './scene';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from './session';
import {
  CREDIT_FONT_SIZE_PT,
  SHEET_BORDER_THICKNESS_MM,
  SHEET_SIDE_COLORS,
  createSheetCreditText,
  deriveSceneTitleBarRect,
  evaluateSheetTitle,
  layoutTitleText,
} from './sheetDrawing';
import {
  DEFAULT_SHEET_THEME,
  MISTERIO_SHEET_THEME,
  MISTERIO_THEME,
  UnsupportedSheetThemeError,
  buildThemedSheetPlan,
  getSheetThemeNameFont,
  getSheetThemeTitleFont,
  resolveSheetTheme,
  themePathToSvgPath,
  type ThemePathOperation,
} from './sheetTheme';
import { GUESSBOARD_TEMPLATE } from './template';

function makeFixture(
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
      width: index === 0 ? 200 : 1200,
      height: index === 0 ? 400 : 800,
      original: new Blob([`original-${suffix}`], { type: 'image/png' }),
      thumbnail: new Blob([`thumbnail-${suffix}`], { type: 'image/png' }),
      thumbnailUrl: `blob:${imageId}`,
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

function expectClose(actual: number, expected: number, tolerance = 0.0001) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

function commandBounds(operation: ThemePathOperation) {
  const xs: number[] = [];
  const ys: number[] = [];

  for (const command of operation.commands) {
    if (command.type === 'Z') {
      continue;
    }
    xs.push(
      command.x,
      ...(command.type === 'C' ? [command.c1x, command.c2x] : []),
    );
    ys.push(
      command.y,
      ...(command.type === 'C' ? [command.c1y, command.c2y] : []),
    );
  }

  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

describe('sheet theme resolution', () => {
  it('keeps Sin tema as the default legacy revision and resolves Misterio revision 1', () => {
    expect(DEFAULT_SHEET_THEME).toEqual({ id: 'none', revision: 1 });
    expect(resolveSheetTheme()).toMatchObject({
      kind: 'legacy',
      id: 'none',
      revision: 1,
      nameFont: 'helvetica',
      titleFont: 'helvetica',
      sideColors: SHEET_SIDE_COLORS,
    });
    expect(resolveSheetTheme(DEFAULT_SHEET_THEME).kind).toBe('legacy');
    expect(getSheetThemeNameFont()).toBe('helvetica');
    expect(getSheetThemeTitleFont()).toBe('helvetica');

    expect(resolveSheetTheme(MISTERIO_SHEET_THEME)).toMatchObject({
      kind: 'themed',
      id: 'mystery',
      revision: 1,
      nameFont: 'fredoka-semibold',
      titleFont: 'fredoka-bold',
    });
    expect(getSheetThemeNameFont(MISTERIO_SHEET_THEME)).toBe(
      'fredoka-semibold',
    );
    expect(getSheetThemeTitleFont(MISTERIO_SHEET_THEME)).toBe('fredoka-bold');
    expect(MISTERIO_THEME.palette.paper).toEqual({
      r: 228 / 255,
      g: 250 / 255,
      b: 244 / 255,
    });
    expect(MISTERIO_THEME.sideColors.blue).toEqual({
      r: 23 / 255,
      g: 70 / 255,
      b: 196 / 255,
    });
    expect(MISTERIO_THEME.sideColors.red).toEqual({
      r: 213 / 255,
      g: 45 / 255,
      b: 61 / 255,
    });
  });

  it('rejects unknown theme IDs and revisions with an explicit compatibility error', () => {
    for (const selection of [
      { id: 'mystery' as const, revision: 2 },
      { id: 'none' as const, revision: 0 },
      { id: 'unknown' as unknown as 'mystery', revision: 1 },
    ]) {
      expect(() => resolveSheetTheme(selection)).toThrow(
        UnsupportedSheetThemeError,
      );
      expect(() => resolveSheetTheme(selection)).toThrow(
        'Esta versión no reconoce el tema del proyecto.',
      );
    }
  });
});

describe('shared themed typography', () => {
  it('matches the approved Fredoka fit sizes for automatic and accented names', () => {
    const automatic = evaluateNameFit(
      'Personaje 24',
      undefined,
      'fredoka-semibold',
    );
    expect(automatic.ready).toBe(true);
    expect(automatic.main.fontSizePt).toBe(9.8);
    expect(automatic.secret.fontSizePt).toBe(8.9);
    expect(automatic.main.font).toBe('fredoka-semibold');

    const blueButterfly = evaluateNameFit(
      'Mariposa azul',
      undefined,
      'fredoka-semibold',
    );
    expect(blueButterfly.main.fontSizePt).toBe(9.1);
    expect(blueButterfly.secret.fontSizePt).toBe(8.2);

    for (const name of ['Luna', 'Órbita', 'José Peña', 'Pingüino']) {
      const fit = evaluateNameFit(name, undefined, 'fredoka-semibold');
      expect(fit.ready).toBe(true);
      expect(fit.main.fontSizePt).toBe(9.8);
      expect(fit.secret.fontSizePt).toBe(9.8);
      expect(fit.missingGlyphs).toEqual([]);
    }
  });

  it('shares measured baselines and fit results across names and titles without changing Sin tema', () => {
    const labelRect = { x: 20, y: 101.2, width: 21.5, height: 4.7 };
    const luna = evaluateNameFit('Luna', undefined, 'fredoka-semibold');
    const jose = evaluateNameFit('José Peña', undefined, 'fredoka-semibold');
    const lunaLayout = layoutLabelText(luna.main, labelRect)!;
    const joseLayout = layoutLabelText(jose.main, labelRect)!;

    expect(lunaLayout.centerX).toBeCloseTo(
      labelRect.x + labelRect.width / 2,
      10,
    );
    expect(lunaLayout.baselineY).toBeCloseTo(joseLayout.baselineY, 10);
    expect(lunaLayout.baselineY).toBeGreaterThan(
      labelRect.y + labelRect.height / 2,
    );
    expect(luna.main.advanceWidthMm).toBeGreaterThan(0);

    const legacy = evaluateNameFit('Luna');
    expect(legacy.main.font).toBeUndefined();
    expect(legacy.main.fontSizePt).toBe(10);
    expect(evaluateNameFit('Luna', undefined, 'helvetica').main).toEqual(
      legacy.main,
    );

    const titleBar = deriveSceneTitleBarRect(
      createSheetScene(GUESSBOARD_TEMPLATE, 'blue'),
    );
    const titleFit = evaluateSheetTitle(
      'Mi colección',
      titleBar,
      'fredoka-bold',
    );
    expect(titleFit.fits).toBe(true);
    expect(titleFit.fontSizePt).toBe(14);
    const titleLayout = layoutTitleText(
      titleBar,
      titleFit.fontSizePt!,
      'fredoka-bold',
      titleFit.text,
    );
    expectClose(
      titleLayout.centerX + titleLayout.baselineOffsetMm,
      titleBar.x + titleBar.width / 2 + titleLayout.baselineOffsetMm,
    );
    expect(titleLayout.baselineOffsetMm).toBeGreaterThan(0);
    expect(titleFit.fits).toBe(true);
    expect(evaluateSheetTitle('Mi colección', titleBar, 'helvetica').fits).toBe(
      true,
    );
    expect(
      evaluateSheetTitle('W'.repeat(80), titleBar, 'fredoka-bold').fits,
    ).toBe(false);
  });

  it('rejects unsupported glyphs and overflowing names with the themed face', () => {
    expect(findMissingGlyphs('Ana 😀', 'fredoka-semibold')).toEqual(['😀']);
    const emoji = evaluateNameFit('Ana 😀', undefined, 'fredoka-semibold');
    expect(emoji.ready).toBe(false);
    expect(emoji.main.blocker?.kind).toBe('missing-glyphs');

    const overflow = evaluateNameFit(
      'Alejandra Maximiliana de la Fuente',
      undefined,
      'fredoka-semibold',
    );
    expect(overflow.ready).toBe(false);
    expect(overflow.main.blocker?.kind).toBe('overflow');
    expect(overflow.secret.blocker?.kind).toBe('overflow');

    const title = evaluateSheetTitle(
      'Ana 😀',
      deriveSceneTitleBarRect(createSheetScene(GUESSBOARD_TEMPLATE, 'blue')),
      'fredoka-bold',
    );
    expect(title.fits).toBe(false);
    expect(title.blocker).toContain('😀');
  });
});

describe('Misterio revision 1 drawing plan', () => {
  it('builds deterministic patterns, protected text areas, frames, captions and rules on both sides', () => {
    const fixture = makeFixture((index) => {
      if (index === 0) {
        return { name: 'José Peña' };
      }
      if (index === 1) {
        return { name: 'Pingüino' };
      }
      if (index === 2) {
        return { name: 'Mariposa azul' };
      }
      return {};
    });
    const plans = (['blue', 'red'] as const).map((side) => {
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
        main: fixture.slots,
      });
      return buildThemedSheetPlan(scene, MISTERIO_THEME, {
        characters: fixture.characters,
        images: fixture.images,
        includeCutMarks: true,
        title: 'Mi colección',
        creditYear: 2030,
      });
    });

    for (const [index, plan] of plans.entries()) {
      const side = index === 0 ? 'blue' : 'red';
      const sideColor = MISTERIO_THEME.sideColors[side];
      const patternOps = plan.operations.filter(
        (operation) =>
          operation.kind === 'path' && operation.role.startsWith('pattern-'),
      );
      expect(patternOps).toHaveLength(
        plans[0]!.operations.filter(
          (operation) =>
            operation.kind === 'path' && operation.role.startsWith('pattern-'),
        ).length,
      );
      expect(patternOps.every((operation) => operation.clipRect)).toBe(true);
      expect(
        patternOps.some(
          (operation) => operation.role === 'pattern-question-curve',
        ),
      ).toBe(true);
      expect(
        patternOps.some((operation) => operation.role === 'pattern-star'),
      ).toBe(true);
      expect(
        patternOps.some(
          (operation) => operation.role === 'pattern-secret-star',
        ),
      ).toBe(true);
      expect(
        patternOps.some(
          (operation) => operation.role === 'pattern-gap-question-curve',
        ),
      ).toBe(true);

      const creditClearIndex = plan.operations.findIndex(
        (operation) => operation.role === 'credit-clear',
      );
      const titleTabIndex = plan.operations.findIndex(
        (operation) => operation.role === 'title-tab',
      );
      const titleText = plan.operations.find(
        (operation) =>
          operation.kind === 'text' && operation.role === 'title-text',
      );
      const creditClear = plan.operations[creditClearIndex]!;
      const titleTab = plan.operations[titleTabIndex]!;
      expect(creditClear.kind).toBe('rect');
      expect(titleTab.kind).toBe('path');

      for (const operation of patternOps as ThemePathOperation[]) {
        const bounds = commandBounds(operation);
        const padding = (operation.strokeWidth ?? 0) / 2;

        if (creditClear.kind === 'rect') {
          const intersectsCredit =
            bounds.x - padding < creditClear.rect.x + creditClear.rect.width &&
            bounds.right + padding > creditClear.rect.x &&
            bounds.y - padding < creditClear.rect.y + creditClear.rect.height &&
            bounds.bottom + padding > creditClear.rect.y;
          expect(intersectsCredit).toBe(false);
        }

        if (titleTab.kind === 'path') {
          const titleBounds = commandBounds(titleTab);
          const intersectsTitle =
            bounds.x - padding < titleBounds.right &&
            bounds.right + padding > titleBounds.x &&
            bounds.y - padding < titleBounds.bottom &&
            bounds.bottom + padding > titleBounds.y;
          expect(intersectsTitle).toBe(false);
        }
      }

      expect(titleTabIndex).toBeGreaterThan(0);
      expect(titleText).toMatchObject({
        kind: 'text',
        font: 'fredoka-bold',
        fontSizePt: 14,
        color: { r: 1, g: 1, b: 1 },
        rotation: 90,
      });
      if (titleTab.kind === 'path') {
        expect(titleTab.fill).toEqual(sideColor);
      }

      const credit = plan.operations.find(
        (operation) =>
          operation.kind === 'text' && operation.role === 'credit-text',
      )!;
      expect(credit).toMatchObject({
        kind: 'text',
        text: createSheetCreditText(2030),
        font: 'helvetica',
        fontSizePt: CREDIT_FONT_SIZE_PT,
        color: MISTERIO_THEME.creditColor,
        rotation: 90,
        url: 'https://solmos.dev',
      });
      if (credit.kind === 'text') {
        expect(credit.linkRect).toBeDefined();
        expect(credit.linkRect!.x).toBeGreaterThan(0);
        expect(credit.linkRect!.x + credit.linkRect!.width).toBeLessThan(18);
      }

      const mainFrames = plan.operations.filter(
        (operation) => operation.role === 'main-frame',
      );
      expect(mainFrames).toHaveLength(24);
      const firstFrame = mainFrames[0]!;
      expect(firstFrame.kind).toBe('path');
      if (firstFrame.kind === 'path') {
        expect(firstFrame.fill).toEqual({ r: 1, g: 1, b: 1 });
        expect(firstFrame.stroke).toEqual(sideColor);
        expect(firstFrame.strokeWidth).toBe(0.38);
        const bounds = commandBounds(firstFrame);
        expectClose(bounds.x, 18 - 0.54);
        expectClose(bounds.y, 78 - 0.54);
        expectClose(bounds.right, 18 + 25.5 + 0.54);
        expectClose(bounds.bottom, 78 + 27.9 + 0.54);
      }

      const mainNameplates = plan.operations.filter(
        (operation) => operation.role === 'main-nameplate',
      );
      expect(mainNameplates).toHaveLength(24);
      for (const nameplate of mainNameplates) {
        expect(nameplate.kind).toBe('path');
        if (nameplate.kind === 'path') {
          expect(nameplate.strokeWidth).toBe(0.32);
          expect(nameplate.stroke).toEqual(sideColor);
        }
      }

      const backings = plan.operations.filter(
        (operation) => operation.role === 'secret-row-backing',
      );
      expect(backings).toHaveLength(2);
      for (const backing of backings) {
        expect(backing.kind).toBe('rect');
        if (backing.kind === 'rect') {
          expect(backing.fill).toEqual({ r: 1, g: 1, b: 1 });
          expectClose(backing.rect.width, 248.4);
          expectClose(backing.rect.height, 24.9);
        }
      }

      const secretBorders = plan.operations.filter(
        (operation) => operation.role === 'secret-border',
      );
      expect(secretBorders).toHaveLength(2 * (13 + 2));
      const verticalBorders = secretBorders.filter(
        (operation) =>
          operation.kind === 'line' &&
          Math.abs(operation.start.x - operation.end.x) < 0.0001,
      );
      expect(verticalBorders).toHaveLength(26);
      const separateSeparators = plan.operations.filter(
        (operation) => operation.role === 'secret-separator',
      );
      expect(separateSeparators).toHaveLength(2);
      expect(
        separateSeparators.map((separator) =>
          separator.kind === 'line' ? separator.start.y : 0,
        ),
      ).toEqual([27.9, 57.75]);
      for (const separator of separateSeparators) {
        expect(separator.kind).toBe('line');
        if (separator.kind === 'line') {
          expectClose(separator.thickness, 0.22);
        }
      }

      const labels = plan.operations.filter(
        (operation) =>
          operation.kind === 'text' && operation.role === 'label-text',
      );
      expect(labels).toHaveLength(48);
      const joseMain = labels.find(
        (operation) =>
          operation.kind === 'text' &&
          operation.text === 'José Peña' &&
          operation.shape === 'main',
      );
      expect(joseMain).toBeDefined();
      if (joseMain?.kind === 'text') {
        const measurement = measureThemedText('José Peña', 'fredoka-semibold');
        expect(joseMain.font).toBe('fredoka-semibold');
        expect(joseMain.color).toEqual(MISTERIO_THEME.palette.nameInk);
        expect(joseMain.fontSizePt).toBe(9.8);
        expectClose(
          joseMain.widthMm,
          (measurement.advanceWidthUnits / measurement.unitsPerEm) *
            joseMain.fontSizePt *
            (25.4 / 72),
        );
      }

      const sheetBorder = plan.operations.find(
        (operation) => operation.role === 'sheet-border',
      )!;
      const cutMarks = plan.operations.filter(
        (operation) => operation.role === 'cut-mark',
      );
      expect(cutMarks).toHaveLength(8);
      expect(sheetBorder.kind).toBe('rect');
      if (sheetBorder.kind === 'rect') {
        expect(sheetBorder.stroke).toEqual({ r: 0, g: 0, b: 0 });
        expect(sheetBorder.strokeWidth).toBe(SHEET_BORDER_THICKNESS_MM);
      }
      for (const mark of cutMarks) {
        expect(mark.kind).toBe('line');
        if (mark.kind === 'line') {
          expect(mark.color).toEqual({ r: 0, g: 0, b: 0 });
          const outside =
            mark.start.x < 0 ||
            mark.end.x < 0 ||
            mark.start.x > 271 ||
            mark.end.x > 271 ||
            mark.start.y < 0 ||
            mark.end.y < 0 ||
            mark.start.y > 192 ||
            mark.end.y > 192;
          expect(outside).toBe(true);
        }
      }
    }

    const bluePattern = plans[0]!.operations
      .filter(
        (operation) =>
          operation.kind === 'path' && operation.role.startsWith('pattern-'),
      )
      .map((operation) =>
        operation.kind === 'path'
          ? [operation.role, themePathToSvgPath(operation.commands)]
          : [],
      );
    const redPattern = plans[1]!.operations
      .filter(
        (operation) =>
          operation.kind === 'path' && operation.role.startsWith('pattern-'),
      )
      .map((operation) =>
        operation.kind === 'path'
          ? [operation.role, themePathToSvgPath(operation.commands)]
          : [],
      );
    expect(bluePattern).toEqual(redPattern);
  });

  it('honors title and grid flags, hidden titles and black borders when color is off', () => {
    const fixture = makeFixture();
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const colorOff = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
      colorGridLines: false,
      includeCutMarks: false,
    });
    expect(colorOff.operations.some((op) => op.role === 'title-tab')).toBe(
      true,
    );
    expect(colorOff.operations.some((op) => op.role === 'title-text')).toBe(
      true,
    );
    for (const operation of colorOff.operations) {
      if (
        operation.kind === 'path' &&
        (operation.role === 'main-frame' || operation.role === 'main-nameplate')
      ) {
        expect(operation.stroke).toEqual({ r: 0, g: 0, b: 0 });
      }
      if (
        operation.kind === 'line' &&
        (operation.role === 'secret-border' ||
          operation.role === 'secret-separator')
      ) {
        expect(operation.color).toEqual({ r: 0, g: 0, b: 0 });
      }
    }
    expect(colorOff.operations.some((op) => op.role === 'cut-mark')).toBe(
      false,
    );

    const hiddenTitle = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
      includeTitleBar: false,
      title: '   ',
    });
    expect(hiddenTitle.title).toBeNull();
    expect(hiddenTitle.operations.some((op) => op.role === 'title-tab')).toBe(
      false,
    );
    expect(hiddenTitle.operations.some((op) => op.role === 'title-text')).toBe(
      false,
    );
    expect(hiddenTitle.operations.some((op) => op.role === 'cut-mark')).toBe(
      false,
    );

    const invalidTitle = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
      includeTitleBar: true,
      title: '   ',
    });
    expect(invalidTitle.title?.fits).toBe(false);
    expect(invalidTitle.operations.some((op) => op.role === 'title-tab')).toBe(
      false,
    );
  });

  it('keeps opaque backings behind white zoom-out margins and matches applied framing crops', () => {
    const fixture = makeFixture((index) =>
      index === 0
        ? { focalPoint: { x: 0.2, y: 0.65 }, zoom: 0.2 }
        : index === 1
          ? { focalPoint: { x: 0.8, y: 0.3 }, zoom: 2.5 }
          : {},
    );
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const plan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
    });
    const firstMainImageIndex = plan.operations.findIndex(
      (operation) =>
        operation.kind === 'image' &&
        operation.characterId === 'character-01' &&
        operation.shape === 'main',
    );
    const firstMainFrameIndex = plan.operations.findIndex(
      (operation) => operation.role === 'main-frame',
    );
    expect(firstMainFrameIndex).toBeLessThan(firstMainImageIndex);
    const firstMainImage = plan.operations[firstMainImageIndex]!;
    expect(firstMainImage.kind).toBe('image');

    if (firstMainImage.kind === 'image') {
      const character = fixture.characters['character-01']!;
      const image = fixture.images[character.imageId]!;
      const framing = calculateFraming(
        { width: image.width, height: image.height },
        GUESSBOARD_CROP_TARGETS,
        { focalPoint: character.focalPoint, zoom: character.zoom },
      );
      expect(firstMainImage.cropRect).toEqual(framing.main);
      expect(firstMainImage.cropRect.x).toBeLessThan(0);
      expect(firstMainImage.cropRect.width).toBeGreaterThan(image.width);
    }

    const firstSecretBackingIndex = plan.operations.findIndex(
      (operation) => operation.role === 'secret-row-backing',
    );
    const firstSecretImageIndex = plan.operations.findIndex(
      (operation) => operation.kind === 'image' && operation.shape === 'secret',
    );
    expect(firstSecretBackingIndex).toBeLessThan(firstSecretImageIndex);
    const firstSecretImage = plan.operations[firstSecretImageIndex]!;
    expect(firstSecretImage.kind).toBe('image');
    if (firstSecretImage.kind === 'image') {
      const character = fixture.characters[firstSecretImage.characterId]!;
      const image = fixture.images[character.imageId]!;
      const framing = calculateFraming(
        { width: image.width, height: image.height },
        GUESSBOARD_CROP_TARGETS,
        { focalPoint: character.focalPoint, zoom: character.zoom },
      );
      expect(firstSecretImage.cropRect).toEqual(framing.secret);
    }
  });

  it('reports invalid names in the plan and through themed readiness', () => {
    const fixture = makeFixture((index) =>
      index === 0 ? { name: 'Sofía Wenceslao' } : {},
    );
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const plan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
    });
    expect(plan.blockedCells).toHaveLength(1);
    expect(plan.blockedCells[0]).toMatchObject({
      shape: 'secret',
      characterId: 'character-01',
      blocker: { kind: 'overflow' },
    });
    const labels = plan.operations.filter(
      (operation) => operation.role === 'label-text',
    );
    expect(labels).toHaveLength(47);
    expect(
      labels.some(
        (operation) =>
          operation.kind === 'text' &&
          operation.characterId === 'character-01' &&
          operation.shape === 'secret',
      ),
    ).toBe(false);

    expect(
      deriveReadiness(fixture.slots, fixture.characters, fixture.images).ready,
    ).toBe(true);
    expect(
      deriveReadiness(
        fixture.slots,
        fixture.characters,
        fixture.images,
        MISTERIO_SHEET_THEME,
      ).ready,
    ).toBe(false);
  });

  it('renders an asymmetric path identically through the shared SVG path serializer', () => {
    const fixture = makeFixture();
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const plan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
    });
    const titleTab = plan.operations.find(
      (operation): operation is ThemePathOperation =>
        operation.kind === 'path' && operation.role === 'title-tab',
    )!;
    const serialized = themePathToSvgPath(titleTab.commands);
    expect(serialized.startsWith('M ')).toBe(true);
    expect(serialized.endsWith('Z')).toBe(true);
    expect(serialized).toContain('C ');
    expect(serialized).not.toMatch(/NaN|Infinity/);

    const transform = createPdfTransform(
      GUESSBOARD_TEMPLATE.sheet,
      A4_LANDSCAPE,
    );
    const transformed = transform.toPdfPoint({ x: 0, y: 0 });
    expect(transformed.x).toBeCloseTo(36.8503937, 5);
  });
});
