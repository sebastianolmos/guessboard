import { describe, expect, it } from 'vitest';
import {
  GUESSBOARD_LABEL_TARGETS,
  LABEL_BASE_FONT_SIZE_PT,
  LABEL_MIN_FONT_SIZE_PT,
  deriveLabelTargets,
  evaluateNameFit,
  findMissingGlyphs,
  formatMeasurement,
  getInlineNameIssue,
  layoutCenteredText,
  layoutLabelText,
  measureLabelTextWidthUnits,
  normalizeNameForLabel,
} from './nameFit';
import { GUESSBOARD_TEMPLATE } from './template';

describe('label targets and text measurement', () => {
  it('derives both template label sizes', () => {
    expect(GUESSBOARD_LABEL_TARGETS).toEqual(
      deriveLabelTargets(GUESSBOARD_TEMPLATE),
    );
    expect(GUESSBOARD_LABEL_TARGETS.main).toEqual({
      widthMm: 21.5,
      heightMm: 4.7,
    });
    expect(GUESSBOARD_LABEL_TARGETS.secret).toEqual({
      widthMm: 19.5,
      heightMm: 4.7,
    });
  });

  it('measures Helvetica text width and supports accented Spanish glyphs', () => {
    expect(measureLabelTextWidthUnits('Ana')).toBeGreaterThan(0);
    expect(measureLabelTextWidthUnits('AV')).toBeLessThan(
      measureLabelTextWidthUnits('A') + measureLabelTextWidthUnits('V'),
    );
    expect(measureLabelTextWidthUnits('')).toBe(0);
    expect(findMissingGlyphs('ÁÉÍÓÚÑÜáéíóúñü¿¡')).toEqual([]);
    expect(findMissingGlyphs('Ana 😀')).toEqual(['😀']);
    expect(formatMeasurement(7.5)).toBe('7,5');
  });

  it('centers label text horizontally and its metric box vertically on a shared baseline', () => {
    const fit = evaluateNameFit('Ana');
    const labelRect = {
      x: 20,
      y: 101.2,
      width: 21.5,
      height: 4.7,
    };
    const layout = layoutLabelText(fit.main, labelRect);

    expect(layout).not.toBeNull();
    expect(layout!.centerX).toBeCloseTo(labelRect.x + labelRect.width / 2, 12);
    expect(layout!.fontSizePt).toBeCloseTo(LABEL_BASE_FONT_SIZE_PT, 9);
    expect(layout!.fontSizeMm).toBeCloseTo(
      (LABEL_BASE_FONT_SIZE_PT * 25.4) / 72,
      12,
    );

    const top = layout!.baselineY - layout!.ascentMm;
    const bottom = layout!.baselineY - layout!.descentMm;

    expect((top + bottom) / 2).toBeCloseTo(
      labelRect.y + labelRect.height / 2,
      12,
    );
    expect(layout!.lineHeightMm).toBeCloseTo(
      layout!.ascentMm - layout!.descentMm,
      12,
    );
    expect(layoutLabelText(evaluateNameFit('   ').main, labelRect)).toBeNull();

    const blockerLayout = layoutCenteredText(labelRect, 6);
    expect(blockerLayout.centerX).toBe(layout!.centerX);
    expect(blockerLayout.fontSizeMm).toBeLessThan(layout!.fontSizeMm);
  });

  it('normalizes outer whitespace and line breaks while preserving the raw name', () => {
    expect(normalizeNameForLabel('  Ana\tMaría  ')).toBe('Ana María');
    expect(normalizeNameForLabel(' \n\t ')).toBe('');
    const fit = evaluateNameFit('  Ana  ');
    expect(fit.raw).toBe('  Ana  ');
    expect(fit.text).toBe('Ana');
    expect(fit.ready).toBe(true);
  });
});

describe('name fit feedback', () => {
  it('fits a short name in both labels at the base font size', () => {
    const fit = evaluateNameFit('Ana');

    expect(fit.ready).toBe(true);
    expect(fit.missingGlyphs).toEqual([]);
    expect(fit.main.fits).toBe(true);
    expect(fit.secret.fits).toBe(true);
    expect(fit.main.fontSizePt).toBeCloseTo(LABEL_BASE_FONT_SIZE_PT, 9);
    expect(fit.secret.fontSizePt).toBeCloseTo(LABEL_BASE_FONT_SIZE_PT, 9);
    expect(fit.main.shrunk).toBe(false);
    expect(fit.secret.shrunk).toBe(false);
    expect(fit.main.widthMm).toBeLessThanOrEqual(fit.main.usableWidthMm);
    expect(fit.secret.widthMm).toBeLessThanOrEqual(fit.secret.usableWidthMm);
    expect(fit.blockers).toEqual([]);
  });

  it('reduces the font size within the provisional range when needed', () => {
    const fit = evaluateNameFit('Diego Herrera');

    expect(fit.ready).toBe(true);
    expect(fit.main.shrunk).toBe(true);
    expect(fit.secret.shrunk).toBe(true);
    expect(fit.main.fontSizePt).toBeGreaterThan(LABEL_MIN_FONT_SIZE_PT);
    expect(fit.secret.fontSizePt).toBeGreaterThanOrEqual(
      LABEL_MIN_FONT_SIZE_PT,
    );
    expect(fit.main.fontSizePt).toBeLessThan(LABEL_BASE_FONT_SIZE_PT);
    expect(fit.secret.fontSizePt).toBeLessThan(LABEL_BASE_FONT_SIZE_PT);
    expect(fit.secret.widthMm).toBeLessThanOrEqual(fit.secret.usableWidthMm);
  });

  it('uses Spanish glyphs without treating them as missing', () => {
    const fit = evaluateNameFit('Ñandú');

    expect(fit.ready).toBe(true);
    expect(fit.missingGlyphs).toEqual([]);
    expect(fit.main.text).toBe('Ñandú');
    expect(fit.secret.text).toBe('Ñandú');
  });

  it('can fit the main label while blocking the narrower secret label', () => {
    const fit = evaluateNameFit('María José Núñez');

    expect(fit.main.fits).toBe(true);
    expect(fit.secret.fits).toBe(false);
    expect(fit.secret.blocker?.kind).toBe('overflow');
    expect(fit.secret.blocker?.message).toContain('etiqueta secreta');
    expect(fit.secret.fontSizePt).toBe(LABEL_MIN_FONT_SIZE_PT);
    expect(fit.secret.widthMm).toBeGreaterThan(fit.secret.usableWidthMm);
    expect(fit.ready).toBe(false);
    expect(fit.blockers).toHaveLength(1);
  });

  it('blocks both labels with measured overflow for a long name', () => {
    const fit = evaluateNameFit('Alejandra Maximiliana de la Fuente');

    expect(fit.ready).toBe(false);
    expect(fit.main.blocker?.kind).toBe('overflow');
    expect(fit.secret.blocker?.kind).toBe('overflow');
    expect(fit.main.blocker?.shortMessage).toBe('No cabe en la etiqueta');
    expect(fit.main.fontSizePt).toBe(LABEL_MIN_FONT_SIZE_PT);
    expect(fit.main.widthMm).toBeGreaterThan(fit.main.usableWidthMm);
    expect(fit.secret.widthMm).toBeGreaterThan(fit.secret.usableWidthMm);
    expect(fit.blockers).toHaveLength(2);
    expect(fit.blockers.join(' ')).toContain('etiqueta principal');
    expect(fit.blockers.join(' ')).toContain('etiqueta secreta');
  });

  it('flags blank whitespace-only names in both labels', () => {
    const fit = evaluateNameFit('   \n\t ');

    expect(fit.ready).toBe(false);
    expect(fit.text).toBe('');
    expect(fit.main.blocker?.kind).toBe('blank');
    expect(fit.secret.blocker?.kind).toBe('blank');
    expect(fit.main.blocker?.shortMessage).toBe('Nombre vacío');
    expect(fit.blockers).toEqual([
      'El nombre está vacío. Escribe un nombre para el personaje.',
    ]);
  });

  it('flags glyphs that the provisional print font cannot encode', () => {
    const fit = evaluateNameFit('Ana 😀');

    expect(fit.ready).toBe(false);
    expect(fit.missingGlyphs).toEqual(['😀']);
    expect(fit.main.blocker?.kind).toBe('missing-glyphs');
    expect(fit.secret.blocker?.kind).toBe('missing-glyphs');
    expect(fit.blockers[0]).toContain('😀');
  });

  it('describes short inline card issues for blank, long and unsupported names', () => {
    expect(getInlineNameIssue(evaluateNameFit('Luna'))).toBeNull();
    expect(getInlineNameIssue(evaluateNameFit('   '))).toBe(
      'Escribe un nombre.',
    );
    expect(
      getInlineNameIssue(evaluateNameFit('Alejandra Maximiliana de la Fuente')),
    ).toBe('El nombre es muy largo. Prueba uno más corto.');
    expect(getInlineNameIssue(evaluateNameFit('Ana 😀'))).toBe(
      'Este símbolo no se puede imprimir: 😀. Prueba otro.',
    );
  });

  it('fits automatic names 1-24 and Spanish glyphs with every themed print face', () => {
    const expectedSizes: Record<
      | 'fredoka-semibold'
      | 'fredoka-bold'
      | 'nunito-extrabold'
      | 'barlow-semicondensed-bold'
      | 'atkinson-hyperlegible-bold',
      { automatic: [number, number]; butterfly: [number, number] }
    > = {
      'fredoka-semibold': { automatic: [9.8, 8.9], butterfly: [9.1, 8.2] },
      'fredoka-bold': { automatic: [9.6, 9.0], butterfly: [9.1, 8.2] },
      'nunito-extrabold': { automatic: [9.4, 8.5], butterfly: [8.8, 7.9] },
      'barlow-semicondensed-bold': {
        automatic: [9.8, 9.8],
        butterfly: [9.8, 9.5],
      },
      'atkinson-hyperlegible-bold': {
        automatic: [9.4, 8.5],
        butterfly: [8.7, 7.9],
      },
    };

    for (const [font, sizes] of Object.entries(expectedSizes) as [
      keyof typeof expectedSizes,
      (typeof expectedSizes)[keyof typeof expectedSizes],
    ][]) {
      for (let number = 1; number <= 24; number += 1) {
        const automatic = evaluateNameFit(
          `Personaje ${number}`,
          undefined,
          font,
        );
        expect(automatic.ready, `${font} Personaje ${number}`).toBe(true);
        expect(automatic.missingGlyphs).toEqual([]);
        expect(automatic.main.font).toBe(font);
        expect(automatic.secret.font).toBe(font);
        expect(automatic.main.fontSizePt).toBeGreaterThanOrEqual(7);
        expect(automatic.secret.fontSizePt).toBeGreaterThanOrEqual(7);
        expect(automatic.main.fontSizePt).toBeLessThanOrEqual(10);
        expect(automatic.secret.fontSizePt).toBeLessThanOrEqual(10);
      }

      const automatic = evaluateNameFit('Personaje 24', undefined, font);
      expect([automatic.main.fontSizePt, automatic.secret.fontSizePt]).toEqual(
        sizes.automatic,
      );
      const butterfly = evaluateNameFit('Mariposa azul', undefined, font);
      expect([butterfly.main.fontSizePt, butterfly.secret.fontSizePt]).toEqual(
        sizes.butterfly,
      );

      for (const name of ['Luna', 'Órbita', 'José Peña', 'Pingüino']) {
        const fit = evaluateNameFit(name, undefined, font);
        expect(fit.ready, `${font} ${name}`).toBe(true);
        expect(fit.missingGlyphs).toEqual([]);
        expect(fit.main.fits).toBe(true);
        expect(fit.secret.fits).toBe(true);
      }

      const labelRect = { x: 20, y: 101.2, width: 21.5, height: 4.7 };
      const lunaLayout = layoutLabelText(
        evaluateNameFit('Luna', undefined, font).main,
        labelRect,
      )!;
      const joseLayout = layoutLabelText(
        evaluateNameFit('José Peña', undefined, font).main,
        labelRect,
      )!;
      expect(lunaLayout.baselineY).toBeCloseTo(joseLayout.baselineY, 10);
      expect(lunaLayout.centerX).toBeCloseTo(
        labelRect.x + labelRect.width / 2,
        10,
      );

      expect(findMissingGlyphs('Ana 😀', font)).toEqual(['😀']);
      const emoji = evaluateNameFit('Ana 😀', undefined, font);
      expect(emoji.ready).toBe(false);
      expect(emoji.main.blocker?.kind).toBe('missing-glyphs');

      const overflow = evaluateNameFit(
        'Alejandra Maximiliana de la Fuente y del Valle',
        undefined,
        font,
      );
      expect(overflow.ready).toBe(false);
      expect(overflow.main.blocker?.kind).toBe('overflow');
      expect(overflow.secret.blocker?.kind).toBe('overflow');
    }
  });

  it('locks Sin tema Helvetica fit as the default when no theme face is requested', () => {
    const defaultFit = evaluateNameFit('José Peña');
    const helveticaFit = evaluateNameFit('José Peña', undefined, 'helvetica');

    expect(defaultFit).toEqual(helveticaFit);
    expect(defaultFit.main.font).toBeUndefined();
    expect(defaultFit.main.advanceWidthMm).toBeUndefined();
    expect(findMissingGlyphs('Ana 😀')).toEqual(
      findMissingGlyphs('Ana 😀', 'helvetica'),
    );
    expect(measureLabelTextWidthUnits('José Peña')).toBeGreaterThan(0);
  });
});
