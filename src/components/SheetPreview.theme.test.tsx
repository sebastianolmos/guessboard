import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { evaluateNameFit } from '../domain/nameFit';
import { createSheetScene } from '../domain/scene';
import {
  createMainSlots,
  type CharacterRecord,
  type ImageRecord,
} from '../domain/session';
import {
  MISTERIO_SHEET_THEME,
  MISTERIO_THEME,
  buildThemedSheetPlan,
  themePathToSvgPath,
  type ThemePathOperation,
} from '../domain/sheetTheme';
import { GUESSBOARD_TEMPLATE } from '../domain/template';
import { CropPreview } from './CropPreview';
import { SheetPreview } from './SheetPreview';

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
});
