import { describe, expect, it } from 'vitest';
import { GUESSBOARD_CROP_TARGETS, calculateFraming } from './crop';
import { evaluateNameFit, findMissingGlyphs, layoutLabelText } from './nameFit';
import type { Rect } from './primitives';
import { measureThemedText } from './printFonts';
import { A4_LANDSCAPE, createPdfTransform } from './pdfTransform';
import { deriveReadiness } from './readiness';
import { createSheetScene } from './scene';
import {
  createMainSlots,
  swapSlots,
  type CharacterRecord,
  type ImageRecord,
} from './session';
import {
  CREDIT_FONT_SIZE_PT,
  SHEET_BORDER_THICKNESS_MM,
  SHEET_SIDE_COLORS,
  SHEET_TITLE_TEXT_COLOR,
  createSheetCreditText,
  deriveSceneTitleBarRect,
  evaluateSheetTitle,
  layoutTitleText,
} from './sheetDrawing';
import {
  CLASICO_SHEET_THEME,
  CLASICO_THEME,
  DEFAULT_SHEET_THEME,
  EXPLORADORES_THEME,
  EXPLORADORES_SHEET_THEME,
  GALAXIA_THEME,
  GALAXIA_SHEET_THEME,
  MISTERIO_SHEET_THEME,
  MISTERIO_THEME,
  NEW_SESSION_SHEET_THEME,
  SHEET_THEME_CHOICES,
  STICKERS_SHEET_THEME,
  STICKERS_THEME,
  THEMED_SHEET_THEMES,
  UnsupportedSheetThemeError,
  buildThemedSheetPlan,
  createNewSessionSheetTheme,
  getSheetThemeNameFont,
  getSheetThemeTitleFont,
  resolveSheetTheme,
  themePathToSvgPath,
  type ThemeImageOperation,
  type ThemePathOperation,
  type ThemedSheetContent,
  type ThemedSheetOperation,
  type ThemedSheetThemeDefinition,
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
    expect(createNewSessionSheetTheme()).toEqual({
      id: 'mystery',
      revision: 1,
    });
    expect(createNewSessionSheetTheme()).not.toBe(NEW_SESSION_SHEET_THEME);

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

type PlanFixture = ReturnType<typeof makeFixture>;
type SheetSide = 'blue' | 'red';

const SHEET_SIDES: readonly SheetSide[] = ['blue', 'red'];

function rgb(hex: string) {
  const value = hex.replace('#', '');
  return {
    r: Number.parseInt(value.slice(0, 2), 16) / 255,
    g: Number.parseInt(value.slice(2, 4), 16) / 255,
    b: Number.parseInt(value.slice(4, 6), 16) / 255,
  };
}

function expectColor(
  actual: { r: number; g: number; b: number } | undefined,
  expected: { r: number; g: number; b: number },
) {
  expect(actual).toBeDefined();
  expectClose(actual!.r, expected.r, 0.0001);
  expectClose(actual!.g, expected.g, 0.0001);
  expectClose(actual!.b, expected.b, 0.0001);
}

function buildPlanFor(
  theme: ThemedSheetThemeDefinition,
  side: SheetSide,
  fixture: PlanFixture,
  overrides: Partial<ThemedSheetContent> = {},
) {
  const scene = createSheetScene(GUESSBOARD_TEMPLATE, side, {
    main: fixture.slots,
  });
  const plan = buildThemedSheetPlan(scene, theme, {
    characters: fixture.characters,
    images: fixture.images,
    ...overrides,
  });
  return { scene, plan };
}

function operationBounds(operation: ThemedSheetOperation) {
  if (operation.kind === 'path') {
    return commandBounds(operation);
  }

  if (operation.kind === 'rect') {
    return {
      x: operation.rect.x,
      y: operation.rect.y,
      right: operation.rect.x + operation.rect.width,
      bottom: operation.rect.y + operation.rect.height,
    };
  }

  if (operation.kind === 'line') {
    return {
      x: Math.min(operation.start.x, operation.end.x),
      y: Math.min(operation.start.y, operation.end.y),
      right: Math.max(operation.start.x, operation.end.x),
      bottom: Math.max(operation.start.y, operation.end.y),
    };
  }

  if (operation.kind === 'image') {
    return {
      x: operation.rect.x,
      y: operation.rect.y,
      right: operation.rect.x + operation.rect.width,
      bottom: operation.rect.y + operation.rect.height,
    };
  }

  return null;
}

function boundsIntersect(
  left: { x: number; y: number; right: number; bottom: number },
  right: Rect,
  padding = 0,
) {
  return (
    left.x - padding < right.x + right.width &&
    left.right + padding > right.x &&
    left.y - padding < right.y + right.height &&
    left.bottom + padding > right.y
  );
}

function rectContains(outer: Rect, inner: Rect, tolerance = 0.001) {
  return (
    outer.x <= inner.x + tolerance &&
    outer.y <= inner.y + tolerance &&
    outer.x + outer.width >= inner.x + inner.width - tolerance &&
    outer.y + outer.height >= inner.y + inner.height - tolerance
  );
}

function hasOpaqueBackingBefore(
  operations: readonly ThemedSheetOperation[],
  imageIndex: number,
  imageRect: Rect,
) {
  for (let index = imageIndex - 1; index >= 0; index -= 1) {
    const candidate = operations[index]!;

    if (candidate.kind === 'rect' && candidate.fill) {
      if (rectContains(candidate.rect, imageRect)) {
        return true;
      }
    }

    if (candidate.kind === 'path' && candidate.fill) {
      const bounds = commandBounds(candidate);
      if (
        rectContains(
          {
            x: bounds.x,
            y: bounds.y,
            width: bounds.right - bounds.x,
            height: bounds.bottom - bounds.y,
          },
          imageRect,
        )
      ) {
        return true;
      }
    }
  }

  return false;
}

function patternSignature(plan: ReturnType<typeof buildThemedSheetPlan>) {
  return plan.operations
    .filter((operation) => operation.role.startsWith('pattern-'))
    .map((operation) => {
      if (operation.kind !== 'path') {
        return [operation.role, operation.key];
      }

      return [
        operation.role,
        themePathToSvgPath(operation.commands),
        operation.fill,
        operation.stroke,
        operation.strokeWidth,
        operation.lineCap,
        operation.lineJoin,
      ];
    });
}

const PATTERN_ROLES: Record<ThemedSheetThemeDefinition['id'], string[]> = {
  mystery: [
    'pattern-question-curve',
    'pattern-star',
    'pattern-gap-question-curve',
    'pattern-secret-star',
  ],
  explorers: [
    'pattern-broad-leaf',
    'pattern-small-leaf',
    'pattern-fern-stem',
    'pattern-fern-leaflets',
  ],
  stickers: [
    'pattern-sticker-star',
    'pattern-sticker-fruit',
    'pattern-sticker-curl',
    'pattern-sticker-sparkle',
  ],
  galaxy: [
    'pattern-constellation',
    'pattern-constellation-node',
    'pattern-faint-star',
    'pattern-gold-sparkle',
  ],
  classic: ['pattern-dot'],
};

describe('complete print theme catalog', () => {
  it('resolves all six revision 1 choices and keeps Sin tema on the legacy branch', () => {
    expect(
      THEMED_SHEET_THEMES.map((theme) => [
        theme.id,
        theme.name,
        theme.nameFont,
        theme.titleFont,
      ]),
    ).toEqual([
      ['mystery', 'Misterio', 'fredoka-semibold', 'fredoka-bold'],
      ['explorers', 'Exploradores', 'nunito-extrabold', 'baloo2-extrabold'],
      ['stickers', 'Stickers', 'fredoka-bold', 'lilita-one'],
      [
        'galaxy',
        'Galaxia',
        'barlow-semicondensed-bold',
        'barlow-condensed-black-italic',
      ],
      ['classic', 'Clásico', 'atkinson-hyperlegible-bold', 'nunito-extrabold'],
    ]);
    expect(SHEET_THEME_CHOICES).toEqual([
      MISTERIO_SHEET_THEME,
      EXPLORADORES_SHEET_THEME,
      STICKERS_SHEET_THEME,
      GALAXIA_SHEET_THEME,
      CLASICO_SHEET_THEME,
      DEFAULT_SHEET_THEME,
    ]);
    expect(
      THEMED_SHEET_THEMES.map((theme) =>
        resolveSheetTheme({
          id: theme.id,
          revision: 1,
        }),
      ),
    ).toEqual([
      MISTERIO_THEME,
      EXPLORADORES_THEME,
      STICKERS_THEME,
      GALAXIA_THEME,
      CLASICO_THEME,
    ]);
    expect(getSheetThemeNameFont(EXPLORADORES_SHEET_THEME)).toBe(
      'nunito-extrabold',
    );
    expect(getSheetThemeTitleFont(STICKERS_SHEET_THEME)).toBe('lilita-one');
    expect(getSheetThemeNameFont(GALAXIA_SHEET_THEME)).toBe(
      'barlow-semicondensed-bold',
    );
    expect(getSheetThemeTitleFont(CLASICO_SHEET_THEME)).toBe(
      'nunito-extrabold',
    );
    expect(resolveSheetTheme(DEFAULT_SHEET_THEME).kind).toBe('legacy');

    expectColor(EXPLORADORES_THEME.palette.paper, rgb('#126451'));
    expectColor(EXPLORADORES_THEME.palette.captions, rgb('#FFF5D9'));
    expectColor(EXPLORADORES_THEME.sideColors.blue, rgb('#153D97'));
    expectColor(EXPLORADORES_THEME.sideColors.red, rgb('#C52C39'));
    expectColor(EXPLORADORES_THEME.palette.nameInk, rgb('#10213D'));
    expectColor(EXPLORADORES_THEME.creditColor, rgb('#FFFFFF'));

    expectColor(STICKERS_THEME.palette.paper, rgb('#C8C4FE'));
    expectColor(STICKERS_THEME.palette.shadow, rgb('#8D64E8'));
    expectColor(STICKERS_THEME.palette.pink, rgb('#FF9FC2'));
    expectColor(STICKERS_THEME.palette.yellow, rgb('#FFE36A'));
    expectColor(STICKERS_THEME.palette.turquoise, rgb('#57E0CB'));
    expectColor(STICKERS_THEME.palette.nameInk, rgb('#29205B'));
    expectColor(STICKERS_THEME.sideColors.blue, rgb('#4834A8'));
    expectColor(STICKERS_THEME.sideColors.red, rgb('#C52B58'));
    expectColor(STICKERS_THEME.creditColor, rgb('#101C3F'));

    expectColor(GALAXIA_THEME.palette.paper, rgb('#101C47'));
    expectColor(GALAXIA_THEME.palette.cyan, rgb('#20E9F5'));
    expectColor(GALAXIA_THEME.palette.yellow, rgb('#FFDA32'));
    expectColor(GALAXIA_THEME.palette.constellation, rgb('#375384'));
    expectColor(GALAXIA_THEME.sideColors.blue, rgb('#2454D8'));
    expectColor(GALAXIA_THEME.sideColors.red, rgb('#CF2447'));
    expectColor(GALAXIA_THEME.creditColor, rgb('#FFFFFF'));

    expectColor(CLASICO_THEME.palette.paper, rgb('#FFFFFF'));
    expectColor(CLASICO_THEME.palette.dots, rgb('#D8D5CC'));
    expectColor(CLASICO_THEME.palette.charcoal, rgb('#19202C'));
    expectColor(CLASICO_THEME.sideColors.blue, rgb('#173E87'));
    expectColor(CLASICO_THEME.sideColors.red, rgb('#C2372A'));
    expectColor(CLASICO_THEME.creditColor, rgb('#101C3F'));

    for (const theme of THEMED_SHEET_THEMES) {
      for (const revision of [0, 2, 99]) {
        expect(() => resolveSheetTheme({ id: theme.id, revision })).toThrow(
          UnsupportedSheetThemeError,
        );
      }
    }
  });

  it('fits approved automatic, Spanish and title labels with every theme face', () => {
    const expectedFits: [
      ThemedSheetThemeDefinition,
      [number, number],
      [number, number],
    ][] = [
      [MISTERIO_THEME, [9.8, 8.9], [9.1, 8.2]],
      [EXPLORADORES_THEME, [9.4, 8.5], [8.8, 7.9]],
      [STICKERS_THEME, [9.6, 9.0], [9.1, 8.2]],
      [GALAXIA_THEME, [9.8, 9.8], [9.8, 9.5]],
      [CLASICO_THEME, [9.4, 8.5], [8.7, 7.9]],
    ];
    const titleBar = deriveSceneTitleBarRect(
      createSheetScene(GUESSBOARD_TEMPLATE, 'blue'),
    );

    for (const [theme, automaticSizes, butterflySizes] of expectedFits) {
      const automatic = evaluateNameFit(
        'Personaje 24',
        undefined,
        theme.nameFont,
      );
      expect([automatic.main.fontSizePt, automatic.secret.fontSizePt]).toEqual(
        automaticSizes,
      );
      const butterfly = evaluateNameFit(
        'Mariposa azul',
        undefined,
        theme.nameFont,
      );
      expect([butterfly.main.fontSizePt, butterfly.secret.fontSizePt]).toEqual(
        butterflySizes,
      );

      for (const name of ['Luna', 'Órbita', 'José Peña', 'Pingüino']) {
        const fit = evaluateNameFit(name, undefined, theme.nameFont);
        expect(fit.ready, `${theme.id} ${name}`).toBe(true);
        expect(fit.missingGlyphs).toEqual([]);
      }

      const title = evaluateSheetTitle(
        '  Mi colección  ',
        titleBar,
        theme.titleFont,
      );
      expect(title.fits).toBe(true);
      expect(title.text).toBe('Mi colección');
      expect(title.fontSizePt).toBe(14);
      expect(title.font).toBe(theme.titleFont);
      const layout = layoutTitleText(titleBar, 14, theme.titleFont, title.text);
      expect(layout.baselineOffsetMm).toBeGreaterThan(0);
      expect(evaluateSheetTitle('Ana 😀', titleBar, theme.titleFont).fits).toBe(
        false,
      );
      expect(
        evaluateSheetTitle('W'.repeat(90), titleBar, theme.titleFont).fits,
      ).toBe(false);
    }
  });

  it('renders both sides for every theme with shared geometry, protected artwork and 96 appearances per pair', () => {
    const fixture = makeFixture((index) => {
      if (index === 0) {
        return {
          name: 'José Peña',
          focalPoint: { x: 0.2, y: 0.65 },
          zoom: 0.2,
        };
      }
      if (index === 1) {
        return { name: 'Pingüino', zoom: 2.5 };
      }
      if (index === 2) {
        return { name: 'Mariposa azul' };
      }
      if (index === 3) {
        return { name: 'Luna' };
      }
      if (index === 4) {
        return { name: 'Órbita' };
      }
      return {};
    });

    for (const theme of THEMED_SHEET_THEMES) {
      const pairPlans = SHEET_SIDES.map((side) => {
        const { scene, plan } = buildPlanFor(theme, side, fixture, {
          includeCutMarks: true,
          includeTitleBar: true,
          colorGridLines: true,
          title: '  Mi colección  ',
          creditYear: 2030,
        });
        const sideColor = theme.sideColors[side];
        const creditClear = plan.operations.find(
          (operation) => operation.role === 'credit-clear',
        )!;
        const titleTab = plan.operations.find(
          (operation) => operation.role === 'title-tab',
        )!;

        expect(plan.theme).toBe(theme);
        expect(plan.side).toBe(side);
        expect(plan.sheet).toEqual(scene.sheet);
        expect(plan.blockedCells).toEqual([]);
        expect(plan.title).toMatchObject({
          text: 'Mi colección',
          fits: true,
          fontSizePt: 14,
          font: theme.titleFont,
        });

        const keys = plan.operations.map((operation) => operation.key);
        expect(new Set(keys).size).toBe(keys.length);

        const operationsByRole = (role: string) =>
          plan.operations.filter((operation) => operation.role === role);
        expect(operationsByRole('sheet-base')).toHaveLength(1);
        expect(operationsByRole('sheet-border')).toHaveLength(1);
        expect(operationsByRole('title-tab')).toHaveLength(1);
        expect(operationsByRole('title-text')).toHaveLength(1);
        expect(operationsByRole('credit-clear')).toHaveLength(1);
        expect(operationsByRole('credit-text')).toHaveLength(1);
        expect(operationsByRole('main-frame')).toHaveLength(24);
        expect(operationsByRole('main-nameplate')).toHaveLength(24);
        expect(operationsByRole('cell-image')).toHaveLength(48);
        expect(operationsByRole('label-text')).toHaveLength(48);
        expect(operationsByRole('secret-row-backing')).toHaveLength(2);
        expect(operationsByRole('secret-border')).toHaveLength(30);
        expect(operationsByRole('secret-separator')).toHaveLength(2);
        expect(operationsByRole('cut-mark')).toHaveLength(8);

        const sheetBase = plan.operations[0]!;
        expect(sheetBase).toMatchObject({ kind: 'rect', role: 'sheet-base' });
        if (sheetBase.kind === 'rect') {
          expectColor(sheetBase.fill, theme.palette.paper);
        }

        const patternEntries = plan.operations
          .map((operation, index) => ({ operation, index }))
          .filter(({ operation }) => operation.role.startsWith('pattern-'));
        expect(patternEntries.length).toBeGreaterThan(0);
        const patternRoles = new Set(
          patternEntries.map(({ operation }) => operation.role),
        );
        for (const role of PATTERN_ROLES[theme.id]) {
          expect(patternRoles, `${theme.id} ${role}`).toContain(role);
        }
        const titleTabIndex = plan.operations.findIndex(
          (operation) => operation.role === 'title-tab',
        );
        const creditClearIndex = plan.operations.findIndex(
          (operation) => operation.role === 'credit-clear',
        );
        const creditTextIndex = plan.operations.findIndex(
          (operation) => operation.role === 'credit-text',
        );
        const firstMainFrameIndex = plan.operations.findIndex(
          (operation) => operation.role === 'main-frame',
        );
        expect(firstMainFrameIndex).toBeGreaterThan(0);
        const titleTabBounds = commandBounds(titleTab as ThemePathOperation);
        const titleTabRect: Rect = {
          x: titleTabBounds.x,
          y: titleTabBounds.y,
          width: titleTabBounds.right - titleTabBounds.x,
          height: titleTabBounds.bottom - titleTabBounds.y,
        };
        const expectedTitleBar = deriveSceneTitleBarRect(scene);
        expectClose(titleTabRect.x, expectedTitleBar.x, 0.001);
        expectClose(titleTabRect.y, expectedTitleBar.y, 0.001);
        expectClose(titleTabRect.width, expectedTitleBar.width, 0.001);
        expectClose(titleTabRect.height, expectedTitleBar.height, 0.001);

        if (creditClear.kind === 'rect') {
          expectColor(creditClear.fill, theme.palette.paper);
        }

        for (const { operation, index } of patternEntries) {
          expect(operation.kind).toBe('path');
          expect(operation.clipRect).toEqual(scene.sheet);
          expect(index).toBeLessThan(titleTabIndex);
          expect(index).toBeLessThan(creditClearIndex);
          expect(index).toBeLessThan(firstMainFrameIndex);
          if (operation.kind === 'path') {
            const bounds = operationBounds(operation)!;
            const padding = (operation.strokeWidth ?? 0) / 2;
            if (creditClear.kind === 'rect') {
              expect(boundsIntersect(bounds, creditClear.rect, padding)).toBe(
                false,
              );
            }
            expect(boundsIntersect(bounds, titleTabRect, padding)).toBe(false);
          }
        }

        expect(titleTab).toMatchObject({ kind: 'path', fill: sideColor });
        if (titleTab.kind === 'path') {
          expect(
            titleTab.commands.some((command) => command.type === 'C'),
          ).toBe(theme.id !== 'classic');
        }
        const titleText = operationsByRole('title-text')[0]!;
        expect(titleText).toMatchObject({
          kind: 'text',
          text: 'Mi colección',
          font: theme.titleFont,
          fontSizePt: 14,
          color: SHEET_TITLE_TEXT_COLOR,
          rotation: 90,
        });

        const credit = operationsByRole('credit-text')[0]!;
        expect(credit).toMatchObject({
          kind: 'text',
          text: createSheetCreditText(2030),
          font: 'helvetica',
          fontSizePt: CREDIT_FONT_SIZE_PT,
          color: theme.creditColor,
          rotation: 90,
          url: 'https://solmos.dev',
        });
        if (credit.kind === 'text') {
          expect(credit.linkRect).toBeDefined();
          expect(credit.linkRect!.x).toBeGreaterThan(0);
          expect(credit.linkRect!.x + credit.linkRect!.width).toBeLessThan(18);
        }
        expect(titleTabIndex).toBeLessThan(creditClearIndex);
        expect(creditClearIndex).toBeLessThan(creditTextIndex);
        expect(creditTextIndex).toBeLessThan(firstMainFrameIndex);

        const mainFrames = operationsByRole('main-frame');
        for (const [index, frame] of mainFrames.entries()) {
          const cell = scene.main.cells[index]!;
          expect(frame.kind).toBe('path');
          if (frame.kind !== 'path') {
            continue;
          }
          const bounds = commandBounds(frame);
          if (theme.id === 'mystery') {
            expectColor(frame.fill, theme.palette.captions);
            expectColor(frame.stroke, sideColor);
            expect(frame.strokeWidth).toBe(0.38);
            expectClose(bounds.x, cell.cell.x - 0.54);
            expectClose(bounds.y, cell.cell.y - 0.54);
            expectClose(bounds.right, cell.cell.x + cell.cell.width + 0.54);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height + 0.54);
          } else if (theme.id === 'explorers') {
            expectColor(frame.fill, theme.palette.ivory);
            expectColor(frame.stroke, sideColor);
            expect(frame.strokeWidth).toBe(0.38);
            expectClose(bounds.x, cell.cell.x - 0.32);
            expectClose(bounds.y, cell.cell.y - 0.32);
            expectClose(bounds.right, cell.cell.x + cell.cell.width + 0.32);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height + 0.32);
          } else if (theme.id === 'stickers') {
            expectColor(frame.fill, { r: 1, g: 1, b: 1 });
            expectColor(frame.stroke, sideColor);
            expect(frame.strokeWidth).toBe(0.36);
            expectClose(bounds.x, cell.cell.x - 0.53);
            expectClose(bounds.y, cell.cell.y - 0.53);
            expectClose(bounds.right, cell.cell.x + cell.cell.width + 0.53);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height + 0.53);
          } else if (theme.id === 'galaxy') {
            expectColor(frame.fill, sideColor);
            expect(frame.stroke).toBeUndefined();
            expectClose(bounds.x, cell.cell.x - 1.21);
            expectClose(bounds.y, cell.cell.y - 1.21);
            expectClose(bounds.right, cell.cell.x + cell.cell.width + 1.21);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height + 1.21);
          } else {
            expectColor(frame.fill, { r: 1, g: 1, b: 1 });
            expectColor(frame.stroke, rgb('#19202C'));
            expect(frame.strokeWidth).toBe(0.2);
            expectClose(bounds.x, cell.cell.x);
            expectClose(bounds.y, cell.cell.y);
            expectClose(bounds.right, cell.cell.x + cell.cell.width);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height);
          }
        }

        const nameplates = operationsByRole('main-nameplate');
        for (const [index, nameplate] of nameplates.entries()) {
          const cell = scene.main.cells[index]!;
          if (theme.id === 'mystery') {
            expect(nameplate).toMatchObject({
              kind: 'path',
              strokeWidth: 0.32,
            });
            if (nameplate.kind === 'path') {
              expectColor(nameplate.stroke, sideColor);
            }
          } else if (theme.id === 'explorers') {
            expect(nameplate).toMatchObject({
              kind: 'line',
              thickness: 0.28,
              start: { x: cell.cell.x - 0.22, y: cell.label.y },
              end: {
                x: cell.cell.x + cell.cell.width + 0.22,
                y: cell.label.y,
              },
            });
            if (nameplate.kind === 'line') {
              expectColor(nameplate.color, sideColor);
            }
          } else if (theme.id === 'stickers') {
            expect(nameplate).toMatchObject({
              kind: 'path',
              strokeWidth: 0.31,
            });
            if (nameplate.kind === 'path') {
              expectColor(nameplate.fill, { r: 1, g: 1, b: 1 });
              expectColor(nameplate.stroke, sideColor);
              const bounds = commandBounds(nameplate);
              expectClose(bounds.x, cell.cell.x - 0.39);
              expectClose(bounds.y, cell.label.y);
              expectClose(bounds.right, cell.cell.x + cell.cell.width + 0.39);
              expectClose(
                bounds.bottom,
                cell.label.y + cell.label.height + 0.4,
              );
            }
          } else if (theme.id === 'galaxy') {
            expect(nameplate).toMatchObject({ kind: 'path' });
            if (nameplate.kind === 'path') {
              expectColor(nameplate.fill, { r: 1, g: 1, b: 1 });
              const bounds = commandBounds(nameplate);
              expectClose(bounds.x, cell.cell.x);
              expectClose(bounds.y, cell.label.y);
              expectClose(bounds.right, cell.cell.x + cell.cell.width);
              expectClose(bounds.bottom, cell.label.y + cell.label.height);
            }
          } else {
            expect(nameplate).toMatchObject({
              kind: 'line',
              thickness: 0.48,
              start: {
                x: cell.cell.x - 0.09,
                y: cell.cell.y + cell.cell.height,
              },
              end: {
                x: cell.cell.x + cell.cell.width + 0.09,
                y: cell.cell.y + cell.cell.height,
              },
            });
            if (nameplate.kind === 'line') {
              expectColor(nameplate.color, sideColor);
            }
          }
        }

        if (theme.id === 'stickers') {
          expect(operationsByRole('main-frame-shadow')).toHaveLength(24);
          expect(operationsByRole('main-frame-backing')).toHaveLength(24);
          const shadow = operationsByRole('main-frame-shadow')[0]!;
          const backing = operationsByRole('main-frame-backing')[0]!;
          const cell = scene.main.cells[0]!;
          expect(shadow).toMatchObject({ kind: 'path' });
          expect(backing).toMatchObject({ kind: 'path' });
          if (shadow.kind === 'path') {
            expectColor(shadow.fill, theme.palette.shadow);
            const bounds = commandBounds(shadow);
            expectClose(bounds.x, cell.cell.x - 1.18 + 0.59);
            expectClose(bounds.y, cell.cell.y - 1.18 + 0.79);
            expectClose(
              bounds.right,
              cell.cell.x + cell.cell.width + 1.18 + 0.59,
            );
            expectClose(
              bounds.bottom,
              cell.cell.y + cell.cell.height + 1.18 + 0.79,
            );
          }
          if (backing.kind === 'path') {
            expectColor(backing.fill, { r: 1, g: 1, b: 1 });
            const bounds = commandBounds(backing);
            expectClose(bounds.x, cell.cell.x - 1.18);
            expectClose(bounds.y, cell.cell.y - 1.18);
            expectClose(bounds.right, cell.cell.x + cell.cell.width + 1.18);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height + 1.18);
          }
        }

        if (theme.id === 'galaxy') {
          expect(operationsByRole('main-frame-rim')).toHaveLength(24);
          expect(operationsByRole('main-frame-accent')).toHaveLength(96);
          const rim = operationsByRole('main-frame-rim')[0]!;
          const accent = operationsByRole('main-frame-accent')[0]!;
          expect(rim).toMatchObject({ kind: 'path' });
          expect(accent).toMatchObject({ kind: 'path' });
          if (rim.kind === 'path') {
            expectColor(rim.fill, theme.palette.cyan);
            const bounds = commandBounds(rim);
            const cell = scene.main.cells[0]!;
            expectClose(bounds.x, cell.cell.x - 1.48);
            expectClose(bounds.y, cell.cell.y - 1.48);
            expectClose(bounds.right, cell.cell.x + cell.cell.width + 1.48);
            expectClose(bounds.bottom, cell.cell.y + cell.cell.height + 1.48);
          }
          if (accent.kind === 'path') {
            expectColor(accent.fill, theme.palette.yellow);
          }
        }

        const labels = operationsByRole('label-text');
        expect(
          labels.filter(
            (operation) =>
              operation.kind === 'text' && operation.shape === 'main',
          ),
        ).toHaveLength(24);
        expect(
          labels.filter(
            (operation) =>
              operation.kind === 'text' && operation.shape === 'secret',
          ),
        ).toHaveLength(24);
        for (const label of labels) {
          expect(label).toMatchObject({
            kind: 'text',
            font: theme.nameFont,
          });
          if (label.kind === 'text') {
            expectColor(label.color, theme.palette.nameInk);
            expect(label.rotation).toBe(0);
          }
        }
        const joseLabel = labels.find(
          (operation) =>
            operation.kind === 'text' &&
            operation.text === 'José Peña' &&
            operation.shape === 'main',
        )!;
        expect(joseLabel).toBeDefined();
        if (joseLabel.kind === 'text') {
          const fit = evaluateNameFit('José Peña', undefined, theme.nameFont);
          expect(joseLabel.fontSizePt).toBe(fit.main.fontSizePt);
        }

        const images = operationsByRole('cell-image');
        expect(images).toHaveLength(48);
        for (const [index, image] of images.entries()) {
          expect(image.kind).toBe('image');
          if (image.kind !== 'image') {
            continue;
          }
          expect(image.rect).toEqual(
            index < 24
              ? scene.main.cells[index]!.image
              : scene.secret.cells[index - 24]!.image,
          );
          expect(new Set(keys).has(image.key)).toBe(true);
        }

        const mainImages = images.filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image' && operation.shape === 'main',
        );
        const secretImages = images.filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image' && operation.shape === 'secret',
        );
        expect(mainImages.map((operation) => operation.mainPosition)).toEqual(
          Array.from({ length: 24 }, (_, index) => index + 1),
        );
        expect(mainImages.map((operation) => operation.characterId)).toEqual(
          fixture.slots,
        );
        expect(secretImages.map((operation) => operation.mainPosition)).toEqual(
          [...GUESSBOARD_TEMPLATE.sides[side].secretOrder],
        );
        expect(secretImages.map((operation) => operation.characterId)).toEqual(
          GUESSBOARD_TEMPLATE.sides[side].secretOrder.map(
            (position) => fixture.slots[position - 1],
          ),
        );

        for (const [index, operation] of plan.operations.entries()) {
          if (operation.kind !== 'image') {
            continue;
          }
          expect(
            hasOpaqueBackingBefore(plan.operations, index, operation.rect),
          ).toBe(true);
        }

        const backings = operationsByRole('cell-image-backing');
        if (theme.id === 'explorers') {
          expect(backings).toHaveLength(48);
        } else if (theme.id === 'galaxy') {
          expect(backings).toHaveLength(24);
        } else {
          expect(backings).toHaveLength(0);
        }
        for (const [index, operation] of plan.operations.entries()) {
          if (operation.kind !== 'image') {
            continue;
          }
          if (
            theme.id === 'explorers' ||
            (theme.id === 'galaxy' && operation.shape === 'main')
          ) {
            expect(plan.operations[index - 1]).toMatchObject({
              kind: 'rect',
              role: 'cell-image-backing',
              rect: operation.rect,
            });
            const previous = plan.operations[index - 1]!;
            if (previous.kind === 'rect') {
              expectColor(previous.fill, { r: 1, g: 1, b: 1 });
            }
          }
        }

        for (const [index, operation] of plan.operations.entries()) {
          if (
            operation.kind !== 'text' ||
            operation.role !== 'label-text' ||
            !operation.characterId ||
            !operation.shape
          ) {
            continue;
          }
          const imageIndex = plan.operations.findIndex(
            (candidate) =>
              candidate.kind === 'image' &&
              candidate.characterId === operation.characterId &&
              candidate.shape === operation.shape,
          );
          expect(imageIndex).toBeGreaterThanOrEqual(0);
          expect(imageIndex).toBeLessThan(index);
          if (operation.shape === 'main') {
            const nameplateIndex = plan.operations.findIndex(
              (candidate) =>
                candidate.role === 'main-nameplate' &&
                candidate.key === `main-nameplate-${operation.cellIndex}`,
            );
            expect(nameplateIndex).toBeGreaterThanOrEqual(0);
            expect(nameplateIndex).toBeLessThan(index);
          }
        }

        const rowBackings = operationsByRole('secret-row-backing');
        expect(rowBackings).toHaveLength(2);
        const expectedBackingFill =
          theme.id === 'explorers' ? theme.palette.ivory : { r: 1, g: 1, b: 1 };
        for (const backing of rowBackings) {
          expect(backing).toMatchObject({ kind: 'rect' });
          if (backing.kind === 'rect') {
            expectColor(backing.fill, expectedBackingFill);
            expectClose(backing.rect.width, 248.4);
            expectClose(backing.rect.height, 24.9);
          }
        }

        const borders = operationsByRole('secret-border');
        expect(borders).toHaveLength(2 * (13 + 2));
        const verticalBorders = borders.filter(
          (operation) =>
            operation.kind === 'line' &&
            Math.abs(operation.start.x - operation.end.x) < 0.0001,
        );
        expect(verticalBorders).toHaveLength(26);
        for (const border of borders) {
          expect(border.kind).toBe('line');
          if (border.kind === 'line') {
            expect(border.thickness).toBeCloseTo(0.35, 6);
            expectColor(border.color, sideColor);
          }
        }
        const separators = operationsByRole('secret-separator');
        expect(
          separators.map((separator) =>
            separator.kind === 'line' ? separator.start.y : 0,
          ),
        ).toEqual([27.9, 57.75]);
        for (const separator of separators) {
          expect(separator.kind).toBe('line');
          if (separator.kind === 'line') {
            expectClose(separator.thickness, 0.22);
            expectColor(separator.color, sideColor);
          }
        }

        const sheetBorder = operationsByRole('sheet-border')[0]!;
        expect(sheetBorder.kind).toBe('rect');
        if (sheetBorder.kind === 'rect') {
          expectColor(sheetBorder.stroke, { r: 0, g: 0, b: 0 });
          expect(sheetBorder.strokeWidth).toBe(SHEET_BORDER_THICKNESS_MM);
        }

        for (const mark of operationsByRole('cut-mark')) {
          expect(mark.kind).toBe('line');
          if (mark.kind === 'line') {
            expectColor(mark.color, { r: 0, g: 0, b: 0 });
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

        return plan;
      });

      const [bluePlan, redPlan] = pairPlans;
      expect(patternSignature(bluePlan!)).toEqual(patternSignature(redPlan!));

      const blueImages = bluePlan!.operations.filter(
        (operation): operation is ThemeImageOperation =>
          operation.kind === 'image',
      );
      const redImages = redPlan!.operations.filter(
        (operation): operation is ThemeImageOperation =>
          operation.kind === 'image',
      );
      const allImages = [...blueImages, ...redImages];
      expect(allImages).toHaveLength(96);
      const appearances = new Map<string, number>();
      for (const image of allImages) {
        appearances.set(
          image.characterId,
          (appearances.get(image.characterId) ?? 0) + 1,
        );
      }
      expect(appearances.size).toBe(24);
      for (const count of appearances.values()) {
        expect(count).toBe(4);
      }

      const blueMain = bluePlan!.operations
        .filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image' && operation.shape === 'main',
        )
        .map((operation) => operation.characterId);
      const redMain = redPlan!.operations
        .filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image' && operation.shape === 'main',
        )
        .map((operation) => operation.characterId);
      const blueSecret = bluePlan!.operations
        .filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image' && operation.shape === 'secret',
        )
        .map((operation) => operation.characterId);
      const redSecret = redPlan!.operations
        .filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image' && operation.shape === 'secret',
        )
        .map((operation) => operation.characterId);
      expect(blueMain).toEqual(redMain);
      expect(blueSecret).not.toEqual(redSecret);
      expect(
        bluePlan!.operations.filter(
          (operation) => operation.role === 'label-text',
        ),
      ).toHaveLength(48);
      expect(
        redPlan!.operations.filter(
          (operation) => operation.role === 'label-text',
        ),
      ).toHaveLength(48);
    }
  }, 60_000);

  it('keeps captions, rims and title tabs while turning borders and rules black when color is off', () => {
    const fixture = makeFixture();
    const { plan: colorOnPlan } = buildPlanFor(
      THEMED_SHEET_THEMES[0]!,
      'blue',
      fixture,
    );
    expect(colorOnPlan.operations.length).toBeGreaterThan(0);

    for (const theme of THEMED_SHEET_THEMES) {
      const side = 'blue';
      const sideColor = theme.sideColors[side];
      const { plan } = buildPlanFor(theme, side, fixture, {
        colorGridLines: false,
        includeTitleBar: true,
        includeCutMarks: false,
        title: 'GuessBoard',
      });

      const byRole = (role: string) =>
        plan.operations.filter((operation) => operation.role === role);
      expect(byRole('cut-mark')).toHaveLength(0);
      const titleTab = byRole('title-tab')[0]!;
      expect(titleTab).toMatchObject({ kind: 'path', fill: sideColor });
      const titleText = byRole('title-text')[0]!;
      expect(titleText).toMatchObject({
        kind: 'text',
        color: SHEET_TITLE_TEXT_COLOR,
      });
      expect(byRole('credit-text')[0]).toMatchObject({
        kind: 'text',
        color: theme.creditColor,
      });

      const mainFrame = byRole('main-frame')[0]!;
      expect(mainFrame.kind).toBe('path');
      if (mainFrame.kind === 'path') {
        if (theme.id === 'galaxy') {
          expectColor(mainFrame.fill, { r: 0, g: 0, b: 0 });
          const rim = byRole('main-frame-rim')[0]!;
          if (rim.kind === 'path') {
            expectColor(rim.fill, theme.palette.cyan);
          }
          for (const accent of byRole('main-frame-accent')) {
            if (accent.kind === 'path') {
              expectColor(accent.fill, theme.palette.yellow);
            }
          }
        } else {
          expectColor(mainFrame.stroke, { r: 0, g: 0, b: 0 });
          if (theme.id === 'explorers') {
            expectColor(mainFrame.fill, theme.palette.ivory);
          } else {
            expectColor(mainFrame.fill, { r: 1, g: 1, b: 1 });
          }
        }
      }

      const nameplate = byRole('main-nameplate')[0]!;
      if (theme.id === 'galaxy') {
        expect(nameplate.kind).toBe('path');
        if (nameplate.kind === 'path') {
          expectColor(nameplate.fill, { r: 1, g: 1, b: 1 });
        }
      } else if (nameplate.kind === 'line') {
        expectColor(nameplate.color, { r: 0, g: 0, b: 0 });
      } else if (nameplate.kind === 'path') {
        expectColor(nameplate.stroke, { r: 0, g: 0, b: 0 });
        if (theme.id === 'stickers') {
          expectColor(nameplate.fill, { r: 1, g: 1, b: 1 });
        }
      }

      const rowBackings = byRole('secret-row-backing');
      expect(rowBackings).toHaveLength(2);
      if (rowBackings[0]?.kind === 'rect') {
        expectColor(
          rowBackings[0].fill,
          theme.id === 'explorers' ? theme.palette.ivory : { r: 1, g: 1, b: 1 },
        );
      }
      for (const rule of [
        ...byRole('secret-border'),
        ...byRole('secret-separator'),
      ]) {
        expect(rule.kind).toBe('line');
        if (rule.kind === 'line') {
          expectColor(rule.color, { r: 0, g: 0, b: 0 });
        }
      }

      const { plan: hiddenTitle } = buildPlanFor(theme, side, fixture, {
        includeTitleBar: false,
        title: '   ',
        includeCutMarks: false,
      });
      expect(hiddenTitle.title).toBeNull();
      expect(
        hiddenTitle.operations.some(
          (operation) => operation.role === 'title-tab',
        ),
      ).toBe(false);
      expect(
        hiddenTitle.operations.some(
          (operation) => operation.role === 'title-text',
        ),
      ).toBe(false);
      expect(
        hiddenTitle.operations.some(
          (operation) => operation.role === 'cut-mark',
        ),
      ).toBe(false);

      const { plan: invalidTitle } = buildPlanFor(theme, side, fixture, {
        includeTitleBar: true,
        title: '   ',
      });
      expect(invalidTitle.title?.fits).toBe(false);
      expect(
        invalidTitle.operations.some(
          (operation) => operation.role === 'title-tab',
        ),
      ).toBe(false);
      expect(
        invalidTitle.operations.some(
          (operation) => operation.role === 'title-text',
        ),
      ).toBe(false);
    }
  });

  it('preserves identity, holes and swaps across every theme and side with opaque portrait backings', () => {
    const fixture = makeFixture((index) =>
      index === 0
        ? { focalPoint: { x: 0.2, y: 0.65 }, zoom: 0.2 }
        : index === 1
          ? { name: 'Pingüino', zoom: 2.5 }
          : index === 2
            ? { name: 'José Peña' }
            : {},
    );
    const swapped = swapSlots(fixture.slots, 0, 5);
    swapped[2] = null;
    swapped[12] = null;
    const holeFixture: PlanFixture = { ...fixture, slots: swapped };

    for (const theme of THEMED_SHEET_THEMES) {
      for (const side of SHEET_SIDES) {
        const { plan } = buildPlanFor(theme, side, holeFixture, {
          includeCutMarks: true,
          includeTitleBar: true,
          colorGridLines: true,
          title: 'Mi colección',
          creditYear: 2030,
        });
        const images = plan.operations.filter(
          (operation): operation is ThemeImageOperation =>
            operation.kind === 'image',
        );
        const labels = plan.operations.filter(
          (operation) => operation.role === 'label-text',
        );
        expect(images).toHaveLength(44);
        expect(labels).toHaveLength(44);
        expect(plan.blockedCells).toEqual([]);
        expect(
          plan.operations.filter(
            (operation) => operation.role === 'main-frame',
          ),
        ).toHaveLength(24);
        expect(
          plan.operations.filter(
            (operation) => operation.role === 'main-nameplate',
          ),
        ).toHaveLength(24);
        expect(
          plan.operations.filter(
            (operation) => operation.role === 'secret-row-backing',
          ),
        ).toHaveLength(2);
        expect(
          plan.operations.filter(
            (operation) => operation.role === 'secret-border',
          ),
        ).toHaveLength(30);
        expect(
          plan.operations.filter(
            (operation) => operation.role === 'secret-separator',
          ),
        ).toHaveLength(2);

        const expectedCharacterAt = (mainPosition: number) =>
          holeFixture.slots[mainPosition - 1] ?? null;
        for (const image of images) {
          expect(image.characterId).toBe(
            expectedCharacterAt(image.mainPosition),
          );
          const character = holeFixture.characters[image.characterId]!;
          const record = holeFixture.images[character.imageId]!;
          const framing = calculateFraming(
            { width: record.width, height: record.height },
            GUESSBOARD_CROP_TARGETS,
            { focalPoint: character.focalPoint, zoom: character.zoom },
          );
          expect(image.cropRect).toEqual(framing[image.shape]);
        }

        const mainPositions = new Set([3, 13]);
        const placedMainPositions = Array.from(
          { length: 24 },
          (_, index) => index + 1,
        ).filter((position) => !mainPositions.has(position));
        expect(
          images
            .filter((operation) => operation.shape === 'main')
            .map((operation) => operation.mainPosition),
        ).toEqual(placedMainPositions);
        expect(
          images
            .filter((operation) => operation.shape === 'secret')
            .map((operation) => operation.mainPosition),
        ).toEqual(
          [...GUESSBOARD_TEMPLATE.sides[side].secretOrder].filter(
            (position) => !mainPositions.has(position),
          ),
        );
        expect(
          images.find(
            (operation) =>
              operation.shape === 'main' && operation.mainPosition === 1,
          ),
        ).toMatchObject({ characterId: fixture.slots[5] });
        expect(
          images.find(
            (operation) =>
              operation.shape === 'main' && operation.mainPosition === 6,
          ),
        ).toMatchObject({ characterId: fixture.slots[0] });
        expect(
          images.some(
            (operation) =>
              operation.mainPosition === 3 || operation.mainPosition === 13,
          ),
        ).toBe(false);

        for (const [index, operation] of plan.operations.entries()) {
          if (operation.kind !== 'image') {
            continue;
          }
          expect(
            hasOpaqueBackingBefore(plan.operations, index, operation.rect),
          ).toBe(true);
        }
        const expectedBackingCount =
          theme.id === 'explorers' ? 44 : theme.id === 'galaxy' ? 22 : 0;
        expect(
          plan.operations.filter(
            (operation) => operation.role === 'cell-image-backing',
          ),
        ).toHaveLength(expectedBackingCount);
      }
    }
  }, 30_000);
});
