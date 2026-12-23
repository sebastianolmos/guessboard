import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { evaluateNameFit } from '../domain/nameFit';
import { getThemedFontCss } from '../domain/printFonts';
import { createSheetScene } from '../domain/scene';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from '../domain/session';
import {
  GALAXIA_THEME,
  MISTERIO_SHEET_THEME,
  MISTERIO_THEME,
  THEMED_SHEET_THEMES,
  buildThemedSheetPlan,
  themePathToSvgPath,
  type ThemePathOperation,
} from '../domain/sheetTheme';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import { CropPreview } from './CropPreview';
import { SheetPreview } from './SheetPreview';

function rgbCss(color: { r: number; g: number; b: number }): string {
  return `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`;
}

function makeFixture(
  characterOverrides: (index: number) => Partial<CharacterRecord> = () => ({}),
  slotsOverride?: (slots: (string | null)[]) => void,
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

  slotsOverride?.(slots);
  return { characters, images, slots };
}

function renderPreview(
  fixture: ReturnType<typeof makeFixture>,
  overrides: Partial<Parameters<typeof SheetPreview>[0]> = {},
) {
  return render(
    <SheetPreview
      side="blue"
      slots={fixture.slots}
      characters={fixture.characters}
      images={fixture.images}
      selectedPosition={null}
      onSelectPosition={vi.fn()}
      onSwapPositions={vi.fn()}
      onCancelSelection={vi.fn()}
      onDragStart={vi.fn()}
      onDragCancel={vi.fn()}
      includeTitleBar
      colorGridLines
      title="Mi colección"
      theme={MISTERIO_SHEET_THEME}
      {...overrides}
    />,
  );
}

describe('Misterio sheet preview rendering', () => {
  it('renders the shared plan on the blue side with Fredoka labels, motifs, title, credit and links', () => {
    const fixture = makeFixture((index) => {
      if (index === 0) {
        return {
          name: '  José Peña  ',
          zoom: 0.2,
          focalPoint: { x: 0.2, y: 0.65 },
        };
      }
      if (index === 1) {
        return { name: 'Pingüino' };
      }
      return {};
    });
    const { container } = renderPreview(fixture);
    const sheet = container.querySelector('[data-testid="sheet-preview"]')!;
    expect(sheet.getAttribute('data-theme')).toBe('mystery');
    expect(sheet.getAttribute('data-theme-revision')).toBe('1');
    expect(sheet.getAttribute('data-side')).toBe('blue');

    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
      main: fixture.slots,
    });
    const plan = buildThemedSheetPlan(scene, MISTERIO_THEME, {
      characters: fixture.characters,
      images: fixture.images,
      includeTitleBar: true,
      colorGridLines: true,
      title: 'Mi colección',
    });

    const renderedKeys = Array.from(
      container.querySelectorAll('[data-key]'),
    ).map((element) => element.getAttribute('data-key'));
    expect(renderedKeys).toEqual(
      plan.operations.map((operation) => operation.key),
    );

    const pathsByRole = (role: string) =>
      Array.from(container.querySelectorAll(`path[data-role="${role}"]`));

    expect(pathsByRole('main-frame')).toHaveLength(24);
    expect(pathsByRole('main-nameplate')).toHaveLength(24);
    expect(pathsByRole('pattern-question-curve').length).toBeGreaterThan(0);
    expect(pathsByRole('pattern-star').length).toBeGreaterThan(0);
    expect(pathsByRole('pattern-secret-star')).toHaveLength(12);
    expect(pathsByRole('title-tab')).toHaveLength(1);
    expect(
      container.querySelectorAll('[data-role="secret-row-backing"]'),
    ).toHaveLength(2);
    expect(
      container.querySelectorAll('[data-role="secret-border"]'),
    ).toHaveLength(2 * 15);
    expect(
      container.querySelectorAll('[data-role="secret-separator"]'),
    ).toHaveLength(2);

    const mainFrame = pathsByRole('main-frame')[0]!;
    expect(mainFrame.getAttribute('fill')).toBe('rgb(255, 255, 255)');
    expect(mainFrame.getAttribute('stroke')).toBe('rgb(23, 70, 196)');
    expect(mainFrame.getAttribute('stroke-width')).toBe('0.38');
    const plannedFrame = plan.operations.find(
      (operation): operation is ThemePathOperation =>
        operation.kind === 'path' && operation.role === 'main-frame',
    )!;
    expect(mainFrame.getAttribute('d')).toBe(
      themePathToSvgPath(plannedFrame.commands),
    );
    const titleTab = pathsByRole('title-tab')[0]!;
    expect(titleTab.getAttribute('fill')).toBe('rgb(23, 70, 196)');

    const labels = Array.from(
      container.querySelectorAll('[data-role="label-text"]'),
    ) as SVGTextElement[];
    expect(labels).toHaveLength(48);
    const joseLabel = labels.find(
      (label) => label.textContent === 'José Peña',
    )!;
    expect(joseLabel).toBeDefined();
    expect(joseLabel.getAttribute('font-family')).toBe('Fredoka, sans-serif');
    expect(joseLabel.getAttribute('font-weight')).toBe('600');
    expect(joseLabel.getAttribute('fill')).toBe('rgb(16, 28, 63)');
    expect(Number(joseLabel.getAttribute('font-size'))).toBeCloseTo(
      (9.8 * 25.4) / 72,
      4,
    );
    expect(
      labels.filter((label) => label.getAttribute('data-shape') === 'main'),
    ).toHaveLength(24);
    expect(
      labels.filter((label) => label.getAttribute('data-shape') === 'secret'),
    ).toHaveLength(24);

    const titleText = container.querySelector('[data-role="title-text"]')!;
    expect(titleText.textContent).toBe('Mi colección');
    expect(titleText.getAttribute('font-family')).toBe('Fredoka, sans-serif');
    expect(titleText.getAttribute('font-weight')).toBe('700');
    expect(titleText.getAttribute('fill')).toBe('rgb(255, 255, 255)');

    const creditLink = container.querySelector('[data-role="credit-link"]')!;
    expect(creditLink.getAttribute('href')).toBe('https://solmos.dev');
    expect(creditLink.getAttribute('target')).toBe('_blank');
    expect(creditLink.getAttribute('rel')).toBe('noopener noreferrer');
    expect(
      container.querySelector('[data-role="credit-text"]')?.textContent,
    ).toContain('Creado por solmos.dev');

    const images = Array.from(
      container.querySelectorAll('svg[data-role="cell-image"]'),
    );
    expect(images).toHaveLength(48);
    const joseMainImage = images.find(
      (image) =>
        image.getAttribute('data-character-id') === 'character-01' &&
        image.getAttribute('data-shape') === 'main',
    )!;
    expect(Number(joseMainImage.getAttribute('x'))).toBe(18);
    expect(Number(joseMainImage.getAttribute('y'))).toBe(78);
    const viewBox = joseMainImage
      .getAttribute('viewBox')!
      .split(' ')
      .map(Number);
    expect(viewBox[0]).toBeLessThan(0);
    expect(viewBox[1]).toBeLessThan(0);
    expect(viewBox[2]).toBeGreaterThan(1200);
    expect(joseMainImage.querySelector('image')?.getAttribute('href')).toBe(
      'blob:image-01',
    );

    const secretFirst = images.find(
      (image) =>
        image.getAttribute('data-shape') === 'secret' &&
        image.getAttribute('data-cell-index') === '0',
    )!;
    expect(secretFirst.getAttribute('data-character-id')).toBe(
      scene.secret.cells[0]!.characterId,
    );

    const mainFrames = Array.from(
      container.querySelectorAll('path[data-role="main-frame"]'),
    );
    const firstMainImage = container.querySelector(
      'svg[data-role="cell-image"][data-shape="main"][data-cell-index="0"]',
    )!;
    expect(
      mainFrames[0]!.compareDocumentPosition(firstMainImage) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('renders the red side with the red player frame and secret permutation', () => {
    const fixture = makeFixture();
    const { container } = renderPreview(fixture, { side: 'red' });
    const sheet = container.querySelector('[data-testid="sheet-preview"]')!;
    expect(sheet.getAttribute('data-side')).toBe('red');
    expect(
      container
        .querySelector('path[data-role="main-frame"]')
        ?.getAttribute('stroke'),
    ).toBe('rgb(213, 45, 61)');
    expect(
      container
        .querySelector('path[data-role="title-tab"]')
        ?.getAttribute('fill'),
    ).toBe('rgb(213, 45, 61)');
    const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'red', {
      main: fixture.slots,
    });
    const secretFirst = container.querySelector(
      'svg[data-role="cell-image"][data-shape="secret"][data-cell-index="0"]',
    )!;
    expect(secretFirst.getAttribute('data-character-id')).toBe(
      scene.secret.cells[0]!.characterId,
    );
  });

  it('keeps blockers, holes and hidden title and color flags in sync with the shared plan', () => {
    const fixture = makeFixture(
      (index) =>
        index === 0 ? { name: 'Alejandra Maximiliana de la Fuente' } : {},
      (slots) => {
        slots[5] = null;
      },
    );
    const { container, rerender } = renderPreview(fixture);
    const blockers = container.querySelectorAll('[data-role="label-blocker"]');
    expect(blockers).toHaveLength(2);
    expect(
      container.querySelectorAll('[data-role="empty-placeholder"]'),
    ).toHaveLength(2);
    expect(
      container.querySelector('[data-role="placeholder-text"]')?.textContent,
    ).toBe('Vacío');

    rerender(
      <SheetPreview
        side="blue"
        slots={fixture.slots}
        characters={fixture.characters}
        images={fixture.images}
        selectedPosition={null}
        onSelectPosition={vi.fn()}
        onSwapPositions={vi.fn()}
        onCancelSelection={vi.fn()}
        onDragStart={vi.fn()}
        onDragCancel={vi.fn()}
        includeTitleBar={false}
        colorGridLines={false}
        title="   "
        theme={MISTERIO_SHEET_THEME}
      />,
    );
    expect(container.querySelectorAll('[data-role="title-tab"]')).toHaveLength(
      0,
    );
    expect(container.querySelectorAll('[data-role="title-text"]')).toHaveLength(
      0,
    );
    expect(
      container
        .querySelector('path[data-role="main-frame"]')
        ?.getAttribute('stroke'),
    ).toBe('rgb(0, 0, 0)');
    expect(
      container
        .querySelector('[data-role="secret-border"]')
        ?.getAttribute('stroke'),
    ).toBe('rgb(0, 0, 0)');
  });

  it('applies themed typography to the editor preview band', () => {
    const fit = evaluateNameFit('José Peña', undefined, 'fredoka-semibold');
    const { container } = render(
      <CropPreview
        label="Tablero"
        labelAriaLabel="Etiqueta principal"
        alt="Vista previa principal"
        imageUrl="blob:image-01"
        source={{ width: 1200, height: 800 }}
        rect={{ x: 0, y: 0, width: 1200, height: 800 }}
        aspect={
          GUESSBOARD_TEMPLATE.main.cell.width /
          GUESSBOARD_TEMPLATE.main.cell.height
        }
        labelFit={fit.main}
        theme={MISTERIO_SHEET_THEME}
      />,
    );
    const band = container.querySelector('[role="group"]')!;
    expect(band.getAttribute('data-theme')).toBe('mystery');
    expect(band).toHaveStyle({ color: 'rgb(16, 28, 63)' });
    expect(container.querySelector('span')).toHaveTextContent('José Peña');
    expect(container.querySelector('span')).toHaveStyle({
      fontWeight: '600',
    });
  });

  it('renders every catalog theme from the shared plan with matching typography, palette and order', () => {
    for (const theme of THEMED_SHEET_THEMES) {
      const fixture = makeFixture((index) => {
        if (index === 0) {
          return {
            name: 'José Peña',
            zoom: 0.2,
            focalPoint: { x: 0.2, y: 0.65 },
          };
        }
        if (index === 1) {
          return { name: 'Pingüino' };
        }
        return {};
      });
      const selection = { id: theme.id, revision: 1 };
      const { container, unmount } = renderPreview(fixture, {
        theme: selection,
        title: 'Mi colección',
      });
      const sheet = container.querySelector('[data-testid="sheet-preview"]')!;
      expect(sheet.getAttribute('data-theme')).toBe(theme.id);
      expect(sheet.getAttribute('data-theme-revision')).toBe('1');
      expect(sheet.getAttribute('data-side')).toBe('blue');

      const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
        main: fixture.slots,
      });
      const plan = buildThemedSheetPlan(scene, theme, {
        characters: fixture.characters,
        images: fixture.images,
        includeTitleBar: true,
        colorGridLines: true,
        title: 'Mi colección',
      });
      const renderedKeys = Array.from(
        container.querySelectorAll('[data-key]'),
      ).map((element) => element.getAttribute('data-key'));
      expect(renderedKeys).toEqual(
        plan.operations.map((operation) => operation.key),
      );

      const patternNodes = container.querySelectorAll(
        '[data-role^="pattern-"]',
      );
      expect(patternNodes.length).toBe(
        plan.operations.filter((operation) =>
          operation.role.startsWith('pattern-'),
        ).length,
      );
      expect(patternNodes.length).toBeGreaterThan(0);

      const mainFrames = container.querySelectorAll(
        'path[data-role="main-frame"]',
      );
      expect(mainFrames).toHaveLength(24);
      expect(
        container.querySelectorAll('[data-role="main-nameplate"]'),
      ).toHaveLength(24);
      expect(
        container.querySelectorAll('[data-role="secret-row-backing"]'),
      ).toHaveLength(2);
      expect(
        container.querySelectorAll('[data-role="secret-border"]'),
      ).toHaveLength(30);
      expect(
        container.querySelectorAll('[data-role="secret-separator"]'),
      ).toHaveLength(2);
      expect(
        container.querySelectorAll('svg[data-role="cell-image"]'),
      ).toHaveLength(48);
      expect(
        container.querySelectorAll('[data-role="label-text"]'),
      ).toHaveLength(48);
      expect(
        container.querySelectorAll('[data-role="title-tab"]'),
      ).toHaveLength(1);
      expect(
        container.querySelectorAll('[data-role="title-text"]'),
      ).toHaveLength(1);

      const firstPattern = patternNodes[0]!;
      const firstFrame = mainFrames[0]!;
      expect(
        firstPattern.compareDocumentPosition(firstFrame) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      const firstImage = container.querySelector(
        'svg[data-role="cell-image"][data-shape="main"][data-cell-index="0"]',
      )!;
      expect(
        firstFrame.compareDocumentPosition(firstImage) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      const firstPlannedFrame = plan.operations.find(
        (operation): operation is ThemePathOperation =>
          operation.kind === 'path' && operation.role === 'main-frame',
      )!;
      expect(firstFrame.getAttribute('fill')).toBe(
        firstPlannedFrame.fill ? rgbCss(firstPlannedFrame.fill) : 'none',
      );
      expect(firstFrame.getAttribute('stroke')).toBe(
        firstPlannedFrame.stroke ? rgbCss(firstPlannedFrame.stroke) : null,
      );
      expect(firstFrame.getAttribute('stroke-width')).toBe(
        firstPlannedFrame.stroke ? String(firstPlannedFrame.strokeWidth) : null,
      );

      const titleTab = container.querySelector('[data-role="title-tab"]')!;
      expect(titleTab.getAttribute('fill')).toBe(rgbCss(theme.sideColors.blue));

      const label = Array.from(
        container.querySelectorAll('[data-role="label-text"]'),
      ).find((element) => element.textContent === 'José Peña')!;
      const nameCss = getThemedFontCss(theme.nameFont);
      expect(label.getAttribute('font-family')).toBe(nameCss.fontFamily);
      expect(label.getAttribute('font-weight')).toBe(
        String(nameCss.fontWeight),
      );
      expect(label.getAttribute('font-style')).toBe(nameCss.fontStyle ?? null);
      expect(label.getAttribute('fill')).toBe(rgbCss(theme.palette.nameInk));

      const titleText = container.querySelector('[data-role="title-text"]')!;
      const titleCss = getThemedFontCss(theme.titleFont);
      expect(titleText.textContent).toBe('Mi colección');
      expect(titleText.getAttribute('font-family')).toBe(titleCss.fontFamily);
      expect(titleText.getAttribute('font-weight')).toBe(
        String(titleCss.fontWeight),
      );
      expect(titleText.getAttribute('font-style')).toBe(
        titleCss.fontStyle ?? null,
      );
      expect(titleText.getAttribute('fill')).toBe('rgb(255, 255, 255)');
      expect(
        container
          .querySelector('[data-role="credit-text"]')
          ?.getAttribute('fill'),
      ).toBe(rgbCss(theme.creditColor));

      if (theme.id === 'stickers') {
        expect(
          container.querySelectorAll('[data-role="main-frame-shadow"]'),
        ).toHaveLength(24);
        expect(
          container.querySelectorAll('[data-role="main-frame-backing"]'),
        ).toHaveLength(24);
      }
      if (theme.id === 'galaxy') {
        expect(
          container.querySelectorAll('[data-role="main-frame-rim"]'),
        ).toHaveLength(24);
        expect(
          container.querySelectorAll('[data-role="main-frame-accent"]'),
        ).toHaveLength(96);
      }
      if (theme.id !== 'explorers' && theme.id !== 'galaxy') {
        expect(
          container.querySelectorAll('[data-role="cell-image-backing"]'),
        ).toHaveLength(0);
      }

      unmount();
    }
  }, 30_000);

  it('keeps blockers, holes, legacy flags and opaque portrait backings in sync for every theme', () => {
    for (const theme of THEMED_SHEET_THEMES) {
      const fixture = makeFixture(
        (index) => {
          if (index === 0) {
            return {
              name: 'Alejandra Maximiliana de la Fuente y del Valle',
            };
          }
          if (index === 1) {
            return { name: 'José Peña' };
          }
          return {};
        },
        (slots) => {
          slots[5] = null;
        },
      );
      const selection = { id: theme.id, revision: 1 };
      const { container, rerender, unmount } = renderPreview(fixture, {
        theme: selection,
      });
      expect(
        container.querySelectorAll('[data-role="label-blocker"]'),
      ).toHaveLength(2);
      expect(
        container
          .querySelectorAll('[data-role="label-blocker"]')[0]
          ?.getAttribute('data-blocker-kind'),
      ).toBe('overflow');
      const placeholders = container.querySelectorAll(
        '[data-role="empty-placeholder"]',
      );
      expect(placeholders).toHaveLength(2);
      expect(
        placeholders[0]?.querySelector('[data-role="placeholder-text"]')
          ?.textContent,
      ).toBe('Vacío');
      expect(
        container.querySelectorAll('svg[data-role="cell-image"]'),
      ).toHaveLength(46);
      expect(
        container.querySelectorAll('[data-role="label-text"]'),
      ).toHaveLength(44);

      const backings = container.querySelectorAll(
        '[data-role="cell-image-backing"]',
      );
      if (theme.id === 'explorers') {
        expect(backings).toHaveLength(46);
        expect(
          container
            .querySelectorAll(
              'svg[data-role="cell-image"][data-shape="main"][data-cell-index="1"]',
            )[0]
            ?.previousElementSibling?.getAttribute('data-role'),
        ).toBe('cell-image-backing');
      } else if (theme.id === 'galaxy') {
        expect(backings).toHaveLength(23);
        expect(
          container.querySelectorAll(
            'svg[data-role="cell-image"][data-shape="secret"]',
          ),
        ).toHaveLength(23);
      } else {
        expect(backings).toHaveLength(0);
      }
      for (const backing of Array.from(backings)) {
        expect(backing.getAttribute('fill')).toBe('rgb(255, 255, 255)');
      }

      rerender(
        <SheetPreview
          side="blue"
          slots={fixture.slots}
          characters={fixture.characters}
          images={fixture.images}
          selectedPosition={null}
          onSelectPosition={vi.fn()}
          onSwapPositions={vi.fn()}
          onCancelSelection={vi.fn()}
          onDragStart={vi.fn()}
          onDragCancel={vi.fn()}
          includeTitleBar={false}
          colorGridLines={false}
          title="   "
          theme={selection}
        />,
      );
      expect(
        container.querySelectorAll('[data-role="title-tab"]'),
      ).toHaveLength(0);
      expect(
        container.querySelectorAll('[data-role="title-text"]'),
      ).toHaveLength(0);
      const frame = container.querySelector('[data-role="main-frame"]')!;
      if (theme.id === 'galaxy') {
        expect(frame.getAttribute('fill')).toBe('rgb(0, 0, 0)');
      } else {
        expect(frame.getAttribute('stroke')).toBe('rgb(0, 0, 0)');
      }
      expect(
        container
          .querySelector('[data-role="secret-border"]')
          ?.getAttribute('stroke'),
      ).toBe('rgb(0, 0, 0)');
      expect(
        container
          .querySelector('[data-role="secret-row-backing"]')
          ?.getAttribute('fill'),
      ).toBe(
        theme.id === 'explorers'
          ? rgbCss(theme.palette.ivory)
          : 'rgb(255, 255, 255)',
      );
      if (theme.id === 'galaxy') {
        expect(
          container
            .querySelector('[data-role="main-frame-rim"]')
            ?.getAttribute('fill'),
        ).toBe(rgbCss(GALAXIA_THEME.palette.cyan));
      }

      unmount();
    }
  }, 30_000);

  it('applies each theme name face and palette to the editor preview band', () => {
    for (const theme of THEMED_SHEET_THEMES) {
      const fit = evaluateNameFit('José Peña', undefined, theme.nameFont);
      const { container, unmount } = render(
        <CropPreview
          label="Tablero"
          labelAriaLabel="Etiqueta principal"
          alt="Vista previa principal"
          imageUrl="blob:image-01"
          source={{ width: 1200, height: 800 }}
          rect={{ x: 0, y: 0, width: 1200, height: 800 }}
          aspect={
            GUESSBOARD_TEMPLATE.main.cell.width /
            GUESSBOARD_TEMPLATE.main.cell.height
          }
          labelFit={fit.main}
          theme={{ id: theme.id, revision: 1 }}
        />,
      );
      const band = container.querySelector('[role="group"]')!;
      const span = container.querySelector('span')!;
      const css = getThemedFontCss(theme.nameFont);
      expect(band.getAttribute('data-theme')).toBe(theme.id);
      expect(span).toHaveTextContent('José Peña');
      expect((span as HTMLElement).style.fontFamily).toBe(
        css.fontFamily.replace(/'/g, ''),
      );
      expect((span as HTMLElement).style.fontWeight).toBe(
        String(css.fontWeight),
      );
      expect((span as HTMLElement).style.fontStyle).toBe(css.fontStyle ?? '');
      expect((span as HTMLElement).style.color).toBe(
        rgbCss(theme.palette.nameInk),
      );
      expect((band as HTMLElement).style.backgroundColor).toBe(
        rgbCss(theme.palette.captions),
      );
      unmount();
    }
  }, 30_000);

  it('matches themed plan blockers and fit decisions in preview cells', () => {
    const fixture = makeFixture((index) => {
      if (index === 0) {
        return { name: 'Sofía Wenceslao' };
      }
      if (index === 1) {
        return { name: 'María José Núñez' };
      }
      if (index === 2) {
        return { name: 'Alejandra Maximiliana de la Fuente y del Valle' };
      }
      return {};
    });

    for (const theme of THEMED_SHEET_THEMES) {
      const scene = createSheetScene(GUESSBOARD_TEMPLATE, 'blue', {
        main: fixture.slots,
      });
      const plan = buildThemedSheetPlan(scene, theme, {
        characters: fixture.characters,
        images: fixture.images,
        includeTitleBar: true,
        colorGridLines: true,
        title: 'Mi colección',
      });
      const { container, unmount } = renderPreview(fixture, {
        theme: { id: theme.id, revision: 1 },
      });

      expect(
        container.querySelectorAll('[data-cell-status="blocked"]'),
      ).toHaveLength(plan.blockedCells.length);
      expect(
        container.querySelectorAll('[data-role="label-blocker"]'),
      ).toHaveLength(plan.blockedCells.length);
      expect(
        container.querySelectorAll('[data-role="label-text"]'),
      ).toHaveLength(48 - plan.blockedCells.length);
      unmount();
    }
  }, 30_000);
});
