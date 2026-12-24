import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseTheme } from './themeHelpers';

const MAIN_SHAPE_ASPECT = 25.5 / (27.9 - 4.7);
const SECRET_SHAPE_ASPECT = 20.7 / (24.9 - 4.7);

async function createCanvasImage(
  page: Page,
  width: number,
  height: number,
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('Canvas 2D context unavailable.');
      }

      context.fillStyle = '#dc2626';
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = '#2563eb';
      context.fillRect(width / 2, 0, width / 2, height);
      return canvas.toDataURL('image/png');
    },
    { width, height },
  );
  const encoded = dataUrl.split(',')[1];

  if (!encoded) {
    throw new Error('Image data URL was empty.');
  }

  return Buffer.from(encoded, 'base64');
}

async function previewStyle(image: Locator) {
  return image.evaluate((element) => {
    const style = (element as HTMLImageElement).style;
    return {
      left: style.left,
      top: style.top,
      width: style.width,
      height: style.height,
    };
  });
}

function percentValue(value: string): number {
  return Number.parseFloat(value);
}

async function hasNoHorizontalOverflow(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      document.body.scrollWidth <= window.innerWidth,
  );
}

async function hasNoVerticalOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
}

async function expectWithinViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 0.5);
}

test('frames both previews and the navigation thumbnail with immediate persistence', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const png = await createCanvasImage(page, 600, 400);
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([{ name: 'foto.png', mimeType: 'image/png', buffer: png }]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'foto' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();

  const cropArea = page.getByRole('group', { name: /Área de encuadre/ });
  await expect(cropArea).toBeVisible();
  const mainPreview = page.getByRole('img', {
    name: 'Vista previa principal de foto',
  });
  const secretPreview = page.getByRole('img', {
    name: 'Vista previa secreta de foto',
  });
  const navigationThumbnail = page
    .getByRole('button', { name: 'Posición 1: foto' })
    .locator('img');
  await expect(mainPreview).toBeVisible();
  await expect(secretPreview).toBeVisible();
  await expect(navigationThumbnail).toBeVisible();

  expect(await hasNoVerticalOverflow(page)).toBe(true);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  await expectWithinViewport(
    page,
    page.getByRole('button', { name: 'Anterior' }),
  );
  await expectWithinViewport(
    page,
    page.getByRole('button', { name: 'Siguiente' }),
  );
  await expectWithinViewport(page, cropArea);
  await expectWithinViewport(page, mainPreview);
  await expectWithinViewport(page, secretPreview);
  await expectWithinViewport(
    page,
    page.getByRole('list', { name: 'Personajes seleccionados' }),
  );
  await expectWithinViewport(
    page,
    page.getByRole('button', { name: 'Volver a Personajes' }),
  );
  await expectWithinViewport(
    page,
    page.getByRole('button', { name: 'Ver mi lámina' }),
  );
  await expect(page.getByText('Personaje 1 de 24')).toBeVisible();

  const previewAspects = await page.evaluate(() => {
    function aspectFor(alt: string) {
      const image = Array.from(document.querySelectorAll('img')).find(
        (candidate) => candidate.alt === alt,
      );
      const frame = image?.parentElement;

      if (!frame) {
        return 0;
      }

      const rect = frame.getBoundingClientRect();
      return rect.width / rect.height;
    }

    return {
      main: aspectFor('Vista previa principal de foto'),
      secret: aspectFor('Vista previa secreta de foto'),
    };
  });
  expect(previewAspects.main).toBeCloseTo(MAIN_SHAPE_ASPECT, 2);
  expect(previewAspects.secret).toBeCloseTo(SECRET_SHAPE_ASPECT, 2);
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('img'))
      .filter(
        (image) =>
          image.alt.startsWith('Vista previa') ||
          image.closest('button[aria-label^="Posición"]'),
      )
      .every((image) => image.complete && image.naturalWidth > 0),
  );

  const slider = page.getByLabel('Zoom');
  const resetButton = page.getByRole('button', {
    name: 'Restablecer encuadre',
  });

  await expect(
    page.getByRole('button', { name: 'Confirmar encuadre' }),
  ).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(slider).toHaveValue('1');
  await expect(page.getByText('1,0×', { exact: true })).toBeVisible();
  await expect(resetButton).toBeDisabled();
  await expect(page.getByText(/Puede verse borrosa al imprimir/)).toHaveCount(
    0,
  );
  await expect(page.getByText('Detalles técnicos')).toHaveCount(0);

  const initialMainStyle = await previewStyle(mainPreview);
  const initialSecretStyle = await previewStyle(secretPreview);
  expect(await previewStyle(navigationThumbnail)).toEqual(initialMainStyle);

  await slider.focus();
  await page.keyboard.press('End');
  await expect(page.getByText('4,5×', { exact: true })).toBeVisible();
  await expect(resetButton).toBeEnabled();
  await expect(
    page.getByText('Puede verse borrosa al imprimir. Puedes usarla igual.'),
  ).toBeVisible();
  await expect(
    page.getByText('Afecta a Tablero y Tarjeta secreta.'),
  ).toBeVisible();
  const technicalDetails = page.getByText('Detalles técnicos');
  await expect(technicalDetails).toBeVisible();
  await expect(
    page.getByText(
      /Vista principal: la zona de recorte ofrece 97 × 88 px; se recomiendan 301 × 274 px a 300 DPI\./,
    ),
  ).not.toBeVisible();
  await technicalDetails.click();
  await expect(
    page.getByText(
      /Vista principal: la zona de recorte ofrece 97 × 88 px; se recomiendan 301 × 274 px a 300 DPI\./,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Vista secreta: la zona de recorte ofrece 91 × 88 px; se recomiendan 244 × 239 px a 300 DPI\./,
    ),
  ).toBeVisible();
  expect(await previewStyle(navigationThumbnail)).toEqual(
    await previewStyle(mainPreview),
  );

  await resetButton.click();
  await expect(slider).toHaveValue('1');
  await expect(page.getByText('1,0×', { exact: true })).toBeVisible();
  await expect(page.getByText(/Puede verse borrosa al imprimir/)).toHaveCount(
    0,
  );
  await expect(page.getByText('Detalles técnicos')).toHaveCount(0);
  expect(await previewStyle(mainPreview)).toEqual(initialMainStyle);
  expect(await previewStyle(secretPreview)).toEqual(initialSecretStyle);
  expect(await previewStyle(navigationThumbnail)).toEqual(initialMainStyle);
  await expect(resetButton).toBeDisabled();

  await cropArea.focus();
  for (let index = 0; index < 10; index += 1) {
    await page.keyboard.press('ArrowLeft');
  }
  await expect
    .poll(async () => {
      const style = await previewStyle(mainPreview);
      return percentValue(style.left) + percentValue(style.width);
    })
    .toBeCloseTo(100, 3);
  const keyboardEdgeMain = await previewStyle(mainPreview);
  const keyboardEdgeSecret = await previewStyle(secretPreview);
  expect(await previewStyle(navigationThumbnail)).toEqual(keyboardEdgeMain);

  for (let index = 0; index < 4; index += 1) {
    await page.keyboard.press('ArrowLeft');
  }
  expect(await previewStyle(mainPreview)).toEqual(keyboardEdgeMain);
  expect(await previewStyle(secretPreview)).toEqual(keyboardEdgeSecret);

  await resetButton.click();
  expect(await previewStyle(mainPreview)).toEqual(initialMainStyle);
  const containerBox = await page.getByTestId('container').boundingBox();

  if (!containerBox) {
    throw new Error('Cropper container has no bounding box.');
  }

  const centerX = containerBox.x + containerBox.width / 2;
  const centerY = containerBox.y + containerBox.height / 2;

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(containerBox.x + containerBox.width - 2, centerY, {
    steps: 6,
  });
  await page.mouse.up();
  await expect
    .poll(async () => percentValue((await previewStyle(mainPreview)).left))
    .toBeCloseTo(0, 3);
  const leftEdgeMain = await previewStyle(mainPreview);
  expect(await previewStyle(navigationThumbnail)).toEqual(leftEdgeMain);

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(containerBox.x + containerBox.width - 2, centerY, {
    steps: 6,
  });
  await page.mouse.up();
  expect(await previewStyle(mainPreview)).toEqual(leftEdgeMain);

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(containerBox.x + 2, centerY, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const style = await previewStyle(mainPreview);
      return percentValue(style.left) + percentValue(style.width);
    })
    .toBeCloseTo(100, 3);

  await resetButton.click();
  expect(await previewStyle(mainPreview)).toEqual(initialMainStyle);

  await page.mouse.move(centerX, centerY);
  await page.mouse.wheel(0, -120);
  await expect
    .poll(async () => Number.parseFloat(await slider.inputValue()))
    .toBeGreaterThan(1);
  await expect(resetButton).toBeEnabled();
  await resetButton.click();
  await expect(slider).toHaveValue('1');

  await slider.focus();
  for (let index = 0; index < 10; index += 1) {
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.getByText('2,0×', { exact: true })).toBeVisible();
  const savedMainStyle = await previewStyle(mainPreview);
  const savedSecretStyle = await previewStyle(secretPreview);
  expect(await previewStyle(navigationThumbnail)).toEqual(savedMainStyle);
  const oldCropBox = await cropArea.boundingBox();

  await page.setViewportSize({ width: 320, height: 844 });
  await expect
    .poll(async () => (await cropArea.boundingBox())?.width ?? 0)
    .not.toBe(oldCropBox?.width ?? 0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await previewStyle(mainPreview)).toEqual(savedMainStyle);
  expect(await previewStyle(secretPreview)).toEqual(savedSecretStyle);
  expect(await previewStyle(navigationThumbnail)).toEqual(savedMainStyle);
  await expect(page.getByText('2,0×', { exact: true })).toBeVisible();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const nav = page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
  await nav.getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Tus personajes' }),
  ).toBeVisible();
  const thumbnail = page.getByRole('img', { name: 'Miniatura de foto' });
  await expect(thumbnail).toBeVisible();
  await expect(thumbnail).toHaveAttribute('src', /^blob:/);

  await nav.getByRole('button', { name: 'Editar' }).click();
  await expect(cropArea).toBeVisible();
  await expect(page.getByText('2,0×', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Confirmar encuadre' }),
  ).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(await previewStyle(mainPreview)).toEqual(savedMainStyle);
  expect(await previewStyle(secretPreview)).toEqual(savedSecretStyle);
  expect(await previewStyle(navigationThumbnail)).toEqual(savedMainStyle);
  expect(errors).toEqual([]);
});

test('uses the full-resolution original for framing and previews', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const png = await createCanvasImage(page, 1536, 1024);
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([{ name: 'atlas.png', mimeType: 'image/png', buffer: png }]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'atlas' }),
  ).toBeVisible();
  const thumbnail = page.getByRole('img', { name: 'Miniatura de atlas' });
  await expect
    .poll(() =>
      thumbnail.evaluate((image: HTMLImageElement) => ({
        width: image.naturalWidth,
        height: image.naturalHeight,
      })),
    )
    .toEqual({ width: 320, height: 213 });
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();

  const cropArea = page.getByRole('group', { name: /Área de encuadre/ });
  await expect(cropArea).toBeVisible();
  const mainPreview = page.getByRole('img', {
    name: 'Vista previa principal de atlas',
  });
  const secretPreview = page.getByRole('img', {
    name: 'Vista previa secreta de atlas',
  });
  const cropperImage = page.getByTestId('container').locator('img');
  const imageSizes = [cropperImage, mainPreview, secretPreview];

  for (const image of imageSizes) {
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
      .toBe(1536);
    await expect
      .poll(() =>
        image.evaluate((node: HTMLImageElement) => node.naturalHeight),
      )
      .toBe(1024);
  }

  const mainSource = await mainPreview.getAttribute('src');
  expect(mainSource).toMatch(/^blob:/);
  expect(await cropperImage.getAttribute('src')).toBe(mainSource);
  expect(await secretPreview.getAttribute('src')).toBe(mainSource);
  const navigationThumbnail = page
    .getByRole('button', { name: 'Posición 1: atlas' })
    .locator('img');
  expect(await navigationThumbnail.getAttribute('src')).not.toBe(mainSource);

  const slider = page.getByLabel('Zoom');
  await slider.focus();
  await page.keyboard.press('End');
  await expect(page.getByText('4,5×', { exact: true })).toBeVisible();
  for (const image of imageSizes) {
    expect(
      await image.evaluate((node: HTMLImageElement) => ({
        width: node.naturalWidth,
        height: node.naturalHeight,
      })),
    ).toEqual({ width: 1536, height: 1024 });
  }
  expect(errors).toEqual([]);
});

test('zooms out below unit with a white background across previews, thumbnail and sheet', async ({
  page,
}) => {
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
  const png = await createCanvasImage(page, 600, 400);
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([{ name: 'foto.png', mimeType: 'image/png', buffer: png }]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'foto' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();

  const slider = page.getByLabel('Zoom');
  const resetButton = page.getByRole('button', {
    name: 'Restablecer encuadre',
  });
  await expect(slider).toHaveAttribute('min', '0.2');
  await expect(slider).toHaveAttribute('max', '4.5');
  await expect(resetButton).toBeDisabled();
  await expect(page.getByText(/Si alejas por debajo de 1×/)).toBeVisible();

  await slider.focus();
  await page.keyboard.press('Home');
  await expect(slider).toHaveValue('0.2');
  await expect(page.getByText('0,2×', { exact: true })).toBeVisible();
  await expect(resetButton).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Alejar' })).toBeDisabled();

  const mainPreview = page.getByRole('img', {
    name: 'Vista previa principal de foto',
  });
  const secretPreview = page.getByRole('img', {
    name: 'Vista previa secreta de foto',
  });

  for (const preview of [mainPreview, secretPreview]) {
    const metrics = await preview.evaluate((image) => {
      const frame = image.parentElement;

      if (!frame) {
        throw new Error('Preview frame missing.');
      }

      const imageRect = image.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      return {
        left: imageRect.left - frameRect.left,
        right: frameRect.right - imageRect.right,
        top: imageRect.top - frameRect.top,
        bottom: frameRect.bottom - imageRect.bottom,
        background: getComputedStyle(frame).backgroundColor,
      };
    });

    expect(metrics.left).toBeGreaterThan(2);
    expect(metrics.right).toBeGreaterThan(2);
    expect(metrics.top).toBeGreaterThan(2);
    expect(metrics.bottom).toBeGreaterThan(2);
    expect(metrics.background).toBe('rgb(255, 255, 255)');
  }

  const cropperMetrics = await page
    .getByTestId('container')
    .evaluate((container) => {
      const image = container.querySelector('img');

      if (!image) {
        throw new Error('Cropper image missing.');
      }

      const imageRect = image.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      return {
        left: imageRect.left - containerRect.left,
        right: containerRect.right - imageRect.right,
        top: imageRect.top - containerRect.top,
        bottom: containerRect.bottom - imageRect.bottom,
        background: getComputedStyle(container).backgroundColor,
      };
    });
  expect(cropperMetrics.left).toBeGreaterThan(2);
  expect(cropperMetrics.right).toBeGreaterThan(2);
  expect(cropperMetrics.top).toBeGreaterThan(2);
  expect(cropperMetrics.bottom).toBeGreaterThan(2);
  expect(cropperMetrics.background).toBe('rgb(255, 255, 255)');

  const navigationThumbnail = page
    .getByRole('button', { name: 'Posición 1: foto' })
    .locator('img');
  expect(await previewStyle(navigationThumbnail)).toEqual(
    await previewStyle(mainPreview),
  );
  const thumbnailBackground = await navigationThumbnail.evaluate((image) => {
    const frame = image.parentElement;
    return frame ? getComputedStyle(frame).backgroundColor : '';
  });
  expect(thumbnailBackground).toBe('rgb(255, 255, 255)');

  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Lámina' })
    .click();
  await chooseTheme(page, 'none');

  const sheet = page.getByTestId('sheet-preview');
  await expect(sheet).toBeVisible();

  for (const cellSelector of [
    '[data-cell-kind="main"][data-cell-index="0"] [data-role="cell-image"]',
    '[data-cell-kind="secret"][data-main-position="1"] [data-role="cell-image"]',
  ]) {
    const cellImage = sheet.locator(cellSelector);
    const viewBox = (await cellImage.getAttribute('viewBox')) ?? '';
    const [x, y, width, height] = viewBox.split(' ').map(Number);

    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
    expect(width).toBeGreaterThan(600);
    expect(height).toBeGreaterThan(400);
    await expect(cellImage.locator('image')).toHaveAttribute('x', '0');
    await expect(cellImage.locator('image')).toHaveAttribute('y', '0');
    await expect(cellImage.locator('image')).toHaveAttribute('width', '600');
    await expect(cellImage.locator('image')).toHaveAttribute('height', '400');
  }

  await expect(sheet.locator('rect').first()).toHaveAttribute(
    'fill',
    '#ffffff',
  );
  expect(errors).toEqual([]);
});

test('warns about low resolution without a confirmation step', async ({
  page,
}) => {
  await page.goto('/');
  const png = await createCanvasImage(page, 60, 40);
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([
      { name: 'pequena.png', mimeType: 'image/png', buffer: png },
    ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'pequena' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();

  await expect(
    page.getByRole('group', { name: /Área de encuadre/ }),
  ).toBeVisible();
  await expect(
    page.getByText('Puede verse borrosa al imprimir. Puedes usarla igual.'),
  ).toBeVisible();
  await expect(
    page.getByText('Afecta a Tablero y Tarjeta secreta.'),
  ).toBeVisible();
  await page.getByText('Detalles técnicos').click();
  await expect(
    page.getByText(
      /Vista principal: la zona de recorte ofrece 43 × 40 px; se recomiendan 301 × 274 px a 300 DPI\./,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Vista secreta: la zona de recorte ofrece 40 × 40 px; se recomiendan 244 × 239 px a 300 DPI\./,
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Confirmar encuadre' }),
  ).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByLabel('Zoom')).toBeEnabled();
  await page.getByRole('button', { name: 'Acercar' }).click();
  await expect(page.getByLabel('Zoom')).toHaveValue('1.1');
});

test('keeps an extreme portrait editable when zoomed out and preserves the template shapes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const png = await createCanvasImage(page, 120, 600);
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([
      { name: 'vertical.png', mimeType: 'image/png', buffer: png },
    ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'vertical' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();

  const slider = page.getByLabel('Zoom');
  await slider.focus();
  await page.keyboard.press('Home');
  await expect(page.getByText('0,2×', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Alejar' })).toBeDisabled();

  const mainPreview = page.getByRole('img', {
    name: 'Vista previa principal de vertical',
  });
  const secretPreview = page.getByRole('img', {
    name: 'Vista previa secreta de vertical',
  });
  const cropperFrame = page
    .getByRole('group', { name: /Área de encuadre de vertical/ })
    .locator('xpath=..');

  const shapes = await page.evaluate(() => {
    function aspectOf(element: Element | null) {
      const rect = element?.getBoundingClientRect();
      return rect && rect.height > 0 ? rect.width / rect.height : 0;
    }

    return {
      cropper: aspectOf(
        document.querySelector('[aria-label^="Área de encuadre"]')
          ?.parentElement ?? null,
      ),
      main: aspectOf(
        document.querySelector('img[alt="Vista previa principal de vertical"]')
          ?.parentElement ?? null,
      ),
      secret: aspectOf(
        document.querySelector('img[alt="Vista previa secreta de vertical"]')
          ?.parentElement ?? null,
      ),
    };
  });
  await expect(cropperFrame).toBeVisible();
  expect(shapes.cropper).toBeCloseTo(SECRET_SHAPE_ASPECT, 2);
  expect(shapes.main).toBeCloseTo(MAIN_SHAPE_ASPECT, 2);
  expect(shapes.secret).toBeCloseTo(SECRET_SHAPE_ASPECT, 2);

  for (const preview of [mainPreview, secretPreview]) {
    const metrics = await preview.evaluate((image) => {
      const frame = image.parentElement;

      if (!frame) {
        throw new Error('Preview frame missing.');
      }

      const imageRect = image.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      return {
        left: imageRect.left - frameRect.left,
        right: frameRect.right - imageRect.right,
        top: imageRect.top - frameRect.top,
        bottom: frameRect.bottom - imageRect.bottom,
        background: getComputedStyle(frame).backgroundColor,
      };
    });
    expect(metrics.left).toBeGreaterThan(1);
    expect(metrics.right).toBeGreaterThan(1);
    expect(metrics.background).toBe('rgb(255, 255, 255)');
  }

  await expect(page.getByText('Personaje 1 de 24')).toBeVisible();
  expect(await hasNoVerticalOverflow(page)).toBe(true);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
});

test('fits the compact editor at 1366 × 768, scrolls the strip and reaches the sheet', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const png = await createCanvasImage(page, 60, 40);
  await page.locator('input[type="file"][multiple]').setInputFiles(
    Array.from({ length: 24 }, (_, index) => ({
      name: `p${String(index + 1).padStart(2, '0')}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  await expect(
    page.getByText('Añadiste 24 personajes. Ya tienes 24 de 24.'),
  ).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();

  await expect(page.getByText('Personaje 24 de 24')).toBeVisible();
  expect(await hasNoVerticalOverflow(page)).toBe(true);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const strip = page.getByRole('list', { name: 'Personajes seleccionados' });
  const activeThumb = page.getByRole('button', { name: 'Posición 24: p24' });
  await expect(activeThumb).toHaveAttribute('aria-pressed', 'true');
  await expectWithinViewport(page, strip);
  await expectWithinViewport(page, activeThumb);
  await expectWithinViewport(
    page,
    page.getByRole('button', { name: 'Ver mi lámina' }),
  );

  const activeVisibility = await activeThumb.evaluate((button) => {
    const stripElement = button.closest('ul');
    const stripRect = stripElement?.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();

    if (!stripElement || !stripRect) {
      throw new Error('Strip missing.');
    }

    return {
      scrollLeft: stripElement.scrollLeft,
      scrollable: stripElement.scrollWidth > stripElement.clientWidth,
      withinLeft: buttonRect.left >= stripRect.left - 1,
      withinRight: buttonRect.right <= stripRect.right + 1,
    };
  });
  expect(activeVisibility.scrollable).toBe(true);
  expect(activeVisibility.scrollLeft).toBeGreaterThan(0);
  expect(activeVisibility.withinLeft).toBe(true);
  expect(activeVisibility.withinRight).toBe(true);

  const scrollRightButton = page.getByRole('button', {
    name: 'Desplazar miniaturas a la derecha',
  });
  const scrollLeftButton = page.getByRole('button', {
    name: 'Desplazar miniaturas a la izquierda',
  });
  await expect(scrollLeftButton).toBeEnabled();
  await expect(scrollRightButton).toBeDisabled();

  await page.getByRole('button', { name: 'Anterior' }).click();
  await expect(page.getByText('Personaje 23 de 24')).toBeVisible();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('p23');

  const scrollLeftBefore = await strip.evaluate(
    (element) => element.scrollLeft,
  );
  await scrollLeftButton.click();
  await expect
    .poll(async () => strip.evaluate((element) => element.scrollLeft))
    .toBeLessThan(scrollLeftBefore);
  await expect(scrollRightButton).toBeEnabled();

  await page.getByRole('button', { name: 'Ver mi lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  expect(errors).toEqual([]);
});
