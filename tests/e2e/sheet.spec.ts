import { expect, test, type Page } from '@playwright/test';

const BLUE_SECRET_ORDER = [
  21, 15, 3, 20, 16, 1, 19, 10, 14, 8, 4, 9, 12, 13, 2, 17, 24, 18, 5, 6, 23,
  22, 11, 7,
];
const RED_SECRET_ORDER = [
  4, 1, 22, 7, 6, 11, 3, 15, 17, 16, 5, 20, 14, 9, 8, 23, 10, 19, 21, 2, 13, 24,
  18, 12,
];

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

      context.fillStyle = '#16a34a';
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = '#f59e0b';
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

async function hasNoHorizontalOverflow(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      document.body.scrollWidth <= window.innerWidth,
  );
}

async function importImages(page: Page, names: readonly string[]) {
  const png = await createCanvasImage(page, 600, 400);
  await page.locator('input[type="file"][multiple]').setInputFiles(
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );

  for (const name of names) {
    await expect(page.getByRole('heading', { level: 4, name })).toBeVisible();
  }
}

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

function expectedImageRect(kind: 'main' | 'secret', index: number) {
  if (kind === 'main') {
    const row = Math.floor(index / 8);
    const column = index % 8;
    return {
      x: 18 + column * 31.5,
      y: 78 + row * 39.35,
      width: 25.5,
      height: 23.2,
    };
  }

  const row = Math.floor(index / 12);
  const column = index % 12;
  return {
    x: 15.7 + column * 20.7,
    y: 7.7 + row * 29.85,
    width: 20.7,
    height: 20.2,
  };
}

test('renders both sheet sides and reflects name and framing edits', async ({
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

  await page.goto('/guessboard/');
  await importImages(page, ['ana', 'bruno', 'carla']);
  await page.getByRole('button', { name: 'Seleccionar a ana' }).click();
  await page.getByRole('button', { name: 'Seleccionar a bruno' }).click();
  await page.getByRole('button', { name: 'Seleccionar a carla' }).click();
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();

  const sheet = page.getByTestId('sheet-preview');
  const blueButton = page.getByRole('button', { name: 'Lado azul' });
  const redButton = page.getByRole('button', { name: 'Lado rojo' });
  const mainCells = sheet.locator('[data-cell-kind="main"]');
  const secretCells = sheet.locator('[data-cell-kind="secret"]');

  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-side', 'blue');
  await expect(blueButton).toHaveAttribute('aria-pressed', 'true');
  await expect(redButton).toHaveAttribute('aria-pressed', 'false');
  await expect(mainCells).toHaveCount(24);
  await expect(secretCells).toHaveCount(24);
  expect(
    await mainCells.evaluateAll((cells) =>
      cells.map((cell) => Number(cell.getAttribute('data-main-position'))),
    ),
  ).toEqual(Array.from({ length: 24 }, (_, index) => index + 1));
  expect(
    await secretCells.evaluateAll((cells) =>
      cells.map((cell) => Number(cell.getAttribute('data-main-position'))),
    ),
  ).toEqual(BLUE_SECRET_ORDER);
  await expect(sheet.locator('[data-role="cell-image"]')).toHaveCount(6);
  await expect(sheet.locator('[data-role="empty-placeholder"]')).toHaveCount(
    42,
  );
  expect(
    (await sheet.locator('[data-role="label-text"]').allTextContents()).sort(),
  ).toEqual(['ana', 'ana', 'bruno', 'bruno', 'carla', 'carla']);
  await expect(
    sheet.locator('[data-main-position="1"] [data-role="cell-image"] image'),
  ).toHaveCount(2);
  expect(
    await sheet
      .locator('[data-main-position="1"] [data-role="cell-image"] image')
      .evaluateAll((images) =>
        images.map((image) => image.getAttribute('href') ?? ''),
      ),
  ).toEqual([expect.stringMatching(/^blob:/), expect.stringMatching(/^blob:/)]);

  const initialMainViewBox = await sheet
    .locator(
      '[data-cell-kind="main"][data-cell-index="0"] [data-role="cell-image"]',
    )
    .getAttribute('viewBox');
  const initialSecretViewBox = await sheet
    .locator(
      '[data-cell-kind="secret"][data-main-position="1"] [data-role="cell-image"]',
    )
    .getAttribute('viewBox');
  expect(initialMainViewBox).toBeTruthy();
  expect(initialSecretViewBox).toBeTruthy();

  await redButton.click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expect(redButton).toHaveAttribute('aria-pressed', 'true');
  await expect(blueButton).toHaveAttribute('aria-pressed', 'false');
  expect(
    await mainCells.evaluateAll((cells) =>
      cells.map((cell) => Number(cell.getAttribute('data-main-position'))),
    ),
  ).toEqual(Array.from({ length: 24 }, (_, index) => index + 1));
  expect(
    await secretCells.evaluateAll((cells) =>
      cells.map((cell) => Number(cell.getAttribute('data-main-position'))),
    ),
  ).toEqual(RED_SECRET_ORDER);
  await expect(sheet.locator('[data-role="cell-image"]')).toHaveCount(6);

  await navigation(page).getByRole('button', { name: 'Editor' }).click();
  await page.getByRole('button', { name: /^Posición 1:/ }).click();
  const nameInput = page.getByRole('textbox', { name: 'Nombre completo' });
  await nameInput.fill('  José Peña  ');
  for (let index = 0; index < 10; index += 1) {
    await page.getByRole('button', { name: 'Acercar' }).click();
  }
  await expect(page.getByText('2,0×', { exact: true })).toBeVisible();

  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  const positionOneCells = sheet.locator('[data-main-position="1"]');
  await expect(positionOneCells).toHaveCount(2);
  await expect(positionOneCells.locator('[data-role="label-text"]')).toHaveText(
    ['José Peña', 'José Peña'],
  );
  const zoomedRedMainViewBox = await sheet
    .locator(
      '[data-cell-kind="main"][data-cell-index="0"] [data-role="cell-image"]',
    )
    .getAttribute('viewBox');
  const zoomedRedSecretViewBox = await sheet
    .locator(
      '[data-cell-kind="secret"][data-main-position="1"] [data-role="cell-image"]',
    )
    .getAttribute('viewBox');
  expect(zoomedRedMainViewBox).not.toBe(initialMainViewBox);
  expect(zoomedRedSecretViewBox).not.toBe(initialSecretViewBox);

  await blueButton.click();
  await expect(sheet).toHaveAttribute('data-side', 'blue');
  await expect(positionOneCells.locator('[data-role="label-text"]')).toHaveText(
    ['José Peña', 'José Peña'],
  );
  const zoomedBlueMainViewBox = await sheet
    .locator(
      '[data-cell-kind="main"][data-cell-index="0"] [data-role="cell-image"]',
    )
    .getAttribute('viewBox');
  const zoomedBlueSecretViewBox = await sheet
    .locator(
      '[data-cell-kind="secret"][data-main-position="1"] [data-role="cell-image"]',
    )
    .getAttribute('viewBox');
  expect(zoomedBlueMainViewBox).toBe(zoomedRedMainViewBox);
  expect(zoomedBlueSecretViewBox).toBe(zoomedRedSecretViewBox);
  expect(zoomedBlueMainViewBox).not.toBe(initialMainViewBox);
  expect(zoomedBlueSecretViewBox).not.toBe(initialSecretViewBox);

  const longName = 'Alejandra Maximiliana de la Fuente';
  await navigation(page).getByRole('button', { name: 'Editor' }).click();
  await page.getByRole('button', { name: /^Posición 1:/ }).click();
  await nameInput.fill(longName);
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(sheet).toHaveAttribute('data-side', 'blue');

  async function expectBlockedCells() {
    await expect(positionOneCells).toHaveCount(2);
    for (let index = 0; index < 2; index += 1) {
      const cell = positionOneCells.nth(index);
      await expect(cell).toHaveAttribute('data-cell-status', 'blocked');
      await expect(cell.locator('[data-role="label-text"]')).toHaveCount(0);
      await expect(cell.locator('[data-role="blocker-text"]')).toHaveText(
        'No cabe',
      );
    }
    await expect(sheet.getByText(longName, { exact: true })).toHaveCount(0);
    await expect(
      page.getByText(
        /^Hay 1 personaje con etiquetas que no se pueden imprimir/,
      ),
    ).toBeVisible();
  }

  await expectBlockedCells();
  await redButton.click();
  await expect(sheet).toHaveAttribute('data-side', 'red');
  await expectBlockedCells();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('scales the sheet preview uniformly at desktop and tablet sizes', async ({
  page,
}) => {
  await page.goto('/guessboard/');
  await importImages(page, ['ana', 'bruno', 'carla']);
  await page.getByRole('button', { name: 'Seleccionar a ana' }).click();
  await page.getByRole('button', { name: 'Seleccionar a bruno' }).click();
  await page.getByRole('button', { name: 'Seleccionar a carla' }).click();
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const sheet = page.getByTestId('sheet-preview');

  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () => (await sheet.boundingBox())?.width ?? 0)
      .toBeGreaterThan(200);

    const metrics = await sheet.evaluate((element) => {
      const sheetRect = element.getBoundingClientRect();
      const scaleX = 271 / sheetRect.width;
      const scaleY = 192 / sheetRect.height;
      const toMm = (rect: DOMRect) => ({
        x: (rect.left - sheetRect.left) * scaleX,
        y: (rect.top - sheetRect.top) * scaleY,
        width: rect.width * scaleX,
        height: rect.height * scaleY,
      });
      const cells = Array.from(
        element.querySelectorAll('[data-cell-kind]'),
        (cell) => {
          const kind = cell.getAttribute('data-cell-kind') as 'main' | 'secret';
          const index = Number(cell.getAttribute('data-cell-index'));
          const imageElement = cell.querySelector(
            '[data-role="cell-image-bounds"], [data-role="placeholder-box"]',
          );
          const labelElement = cell.querySelector(
            '[data-role="label-text"], [data-role="blocker-text"]',
          );

          return {
            kind,
            index,
            image: imageElement
              ? toMm(imageElement.getBoundingClientRect())
              : null,
            label: {
              x: Number(cell.getAttribute('data-label-x')),
              y: Number(cell.getAttribute('data-label-y')),
              width: Number(cell.getAttribute('data-label-width')),
              height: Number(cell.getAttribute('data-label-height')),
            },
            labelText: labelElement
              ? toMm(labelElement.getBoundingClientRect())
              : null,
          };
        },
      );

      return {
        sheet: { width: sheetRect.width, height: sheetRect.height },
        cells,
      };
    });

    const scaleX = metrics.sheet.width / 271;
    const scaleY = metrics.sheet.height / 192;
    expect(Math.abs(scaleX - scaleY)).toBeLessThan(scaleX * 0.01);

    for (const cell of metrics.cells) {
      expect(cell.image).not.toBeNull();
      const image = cell.image!;
      const expected = expectedImageRect(cell.kind, cell.index);
      expect(Math.abs(image.x - expected.x)).toBeLessThan(0.8);
      expect(Math.abs(image.y - expected.y)).toBeLessThan(0.8);
      expect(Math.abs(image.width - expected.width)).toBeLessThan(0.8);
      expect(Math.abs(image.height - expected.height)).toBeLessThan(0.8);
      expect(image.x).toBeGreaterThanOrEqual(-0.8);
      expect(image.y).toBeGreaterThanOrEqual(-0.8);
      expect(image.x + image.width).toBeLessThanOrEqual(271 + 0.8);
      expect(image.y + image.height).toBeLessThanOrEqual(192 + 0.8);

      if (cell.labelText) {
        const labelText = cell.labelText;
        expect(labelText.x).toBeGreaterThanOrEqual(cell.label.x - 1);
        expect(labelText.y).toBeGreaterThanOrEqual(cell.label.y - 1);
        expect(labelText.x + labelText.width).toBeLessThanOrEqual(
          cell.label.x + cell.label.width + 1,
        );
        expect(labelText.y + labelText.height).toBeLessThanOrEqual(
          cell.label.y + cell.label.height + 1,
        );
      }
    }

    expect(await hasNoHorizontalOverflow(page)).toBe(true);
  }
});
