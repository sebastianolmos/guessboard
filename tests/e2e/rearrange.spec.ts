import { expect, test, type Locator, type Page } from '@playwright/test';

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

function mainCell(page: Page, index: number): Locator {
  return page.locator(
    `[data-testid="sheet-preview"] [data-cell-kind="main"][data-cell-index="${index}"]`,
  );
}

function secretCellForMainPosition(page: Page, mainPosition: number): Locator {
  return page.locator(
    `[data-testid="sheet-preview"] [data-cell-kind="secret"][data-main-position="${mainPosition}"]`,
  );
}

async function centerOf(locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();

  if (!box) {
    throw new Error('Expected a visible bounding box.');
  }

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragCellOntoCell(page: Page, source: Locator, target: Locator) {
  const sourceCenter = await centerOf(source);
  const targetCenter = await centerOf(target);

  await page.mouse.move(sourceCenter.x, sourceCenter.y);
  await page.mouse.down();
  await page.mouse.move(sourceCenter.x + 8, sourceCenter.y, { steps: 2 });
  await page.mouse.move(targetCenter.x, targetCenter.y, { steps: 10 });
  await expect(target).toHaveAttribute('data-drop-target', 'true');
  await page.mouse.up();
}

test('drags occupied and empty positions consistently on both sides and cancels outside drops', async ({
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
  await importImages(page, ['ana', 'bruno']);
  await page.getByRole('button', { name: 'Seleccionar a ana' }).click();
  await page.getByRole('button', { name: 'Seleccionar a bruno' }).click();
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const firstId = await mainCell(page, 0).getAttribute('data-character-id');
  const secondId = await mainCell(page, 1).getAttribute('data-character-id');
  expect(firstId).toBeTruthy();
  expect(secondId).toBeTruthy();

  await dragCellOntoCell(page, mainCell(page, 0), mainCell(page, 1));

  await expect(mainCell(page, 0)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(mainCell(page, 1)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(secretCellForMainPosition(page, 1)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(secretCellForMainPosition(page, 2)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(
    page.getByText(/^Intercambiadas la posición 1 \(ana\) y la posición 2/),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Lado rojo' }).click();
  await expect(page.getByTestId('sheet-preview')).toHaveAttribute(
    'data-side',
    'red',
  );
  await expect(mainCell(page, 0)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(mainCell(page, 1)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(secretCellForMainPosition(page, 1)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(secretCellForMainPosition(page, 2)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );

  await dragCellOntoCell(page, mainCell(page, 0), mainCell(page, 2));

  await expect(mainCell(page, 0)).toHaveAttribute('data-character-id', '');
  await expect(mainCell(page, 2)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(secretCellForMainPosition(page, 1)).toHaveAttribute(
    'data-character-id',
    '',
  );
  await expect(secretCellForMainPosition(page, 3)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(
    page.getByText(
      /^Intercambiadas la posición 1 \(bruno\) y la posición 3 vacía/,
    ),
  ).toBeVisible();

  const sourceCenter = await centerOf(mainCell(page, 2));
  await page.mouse.move(sourceCenter.x, sourceCenter.y);
  await page.mouse.down();
  await page.mouse.move(sourceCenter.x + 8, sourceCenter.y, { steps: 2 });
  await page.mouse.move(4, 4, { steps: 10 });
  await page.mouse.up();

  await expect(mainCell(page, 2)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(mainCell(page, 1)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(
    page.locator('p[aria-live="polite"]').filter({
      hasText: /^Movimiento cancelado\./,
    }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Lado azul' }).click();
  await expect(secretCellForMainPosition(page, 3)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );

  await dragCellOntoCell(page, mainCell(page, 2), mainCell(page, 0));
  await dragCellOntoCell(page, mainCell(page, 0), mainCell(page, 1));

  await expect(mainCell(page, 0)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(mainCell(page, 1)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(mainCell(page, 2)).toHaveAttribute('data-character-id', '');
  expect(errors).toEqual([]);
});

test('selects and swaps with the keyboard without scrolling or losing focus', async ({
  page,
}) => {
  await page.goto('/guessboard/');
  await importImages(page, ['ana', 'bruno']);
  await page.getByRole('button', { name: 'Seleccionar a ana' }).click();
  await page.getByRole('button', { name: 'Seleccionar a bruno' }).click();
  await navigation(page).getByRole('button', { name: 'Lámina' }).click();

  const firstId = await mainCell(page, 0).getAttribute('data-character-id');
  const secondId = await mainCell(page, 1).getAttribute('data-character-id');

  await mainCell(page, 0).focus();
  await expect(mainCell(page, 0)).toBeFocused();
  const scrollBeforeSelect = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Enter');
  await expect(mainCell(page, 0)).toHaveAttribute('data-swap-source', 'true');
  await expect(
    page.getByText(/^Posición 1 \(ana\) seleccionada/),
  ).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBeforeSelect);

  await page.keyboard.press('Tab');
  await expect(mainCell(page, 1)).toBeFocused();
  const scrollBeforeSwap = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Space');

  await expect(mainCell(page, 0)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(mainCell(page, 1)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(secretCellForMainPosition(page, 1)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(secretCellForMainPosition(page, 2)).toHaveAttribute(
    'data-character-id',
    firstId!,
  );
  await expect(mainCell(page, 1)).toBeFocused();
  await expect(mainCell(page, 1)).toHaveAttribute('data-swap-source', 'false');
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBeforeSwap);

  await mainCell(page, 0).focus();
  await page.keyboard.press('Enter');
  await expect(mainCell(page, 0)).toHaveAttribute('data-swap-source', 'true');
  await page.keyboard.press('Escape');
  await expect(mainCell(page, 0)).toHaveAttribute('data-swap-source', 'false');
  await expect(mainCell(page, 0)).toBeFocused();
  await expect(mainCell(page, 0)).toHaveAttribute(
    'data-character-id',
    secondId!,
  );
  await expect(
    page.getByText(/^Selección cancelada\. Las posiciones no han cambiado\./),
  ).toBeVisible();
});

test.describe('sheet rearrangement with touch enabled', () => {
  test.use({ hasTouch: true });

  test('taps two positions to swap and lets vertical swipes scroll over the sheet', async ({
    page,
  }) => {
    await page.goto('/guessboard/');
    await importImages(page, ['ana', 'bruno']);
    await page.getByRole('button', { name: 'Seleccionar a ana' }).click();
    await page.getByRole('button', { name: 'Seleccionar a bruno' }).click();
    await navigation(page).getByRole('button', { name: 'Lámina' }).click();

    const firstId = await mainCell(page, 0).getAttribute('data-character-id');
    const secondId = await mainCell(page, 1).getAttribute('data-character-id');
    const firstCenter = await centerOf(mainCell(page, 0));
    const secondCenter = await centerOf(mainCell(page, 1));

    await page.touchscreen.tap(firstCenter.x, firstCenter.y);
    await expect(mainCell(page, 0)).toHaveAttribute('data-swap-source', 'true');
    await page.touchscreen.tap(secondCenter.x, secondCenter.y);

    await expect(mainCell(page, 0)).toHaveAttribute(
      'data-character-id',
      secondId!,
    );
    await expect(mainCell(page, 1)).toHaveAttribute(
      'data-character-id',
      firstId!,
    );
    await expect(secretCellForMainPosition(page, 1)).toHaveAttribute(
      'data-character-id',
      secondId!,
    );
    await expect(secretCellForMainPosition(page, 2)).toHaveAttribute(
      'data-character-id',
      firstId!,
    );

    const sheetBox = await page.getByTestId('sheet-preview').boundingBox();

    if (!sheetBox) {
      throw new Error('Expected the sheet preview to be visible.');
    }

    const viewport = page.viewportSize();

    if (!viewport) {
      throw new Error('Expected a configured viewport.');
    }

    const client = await page.context().newCDPSession(page);
    const startX = sheetBox.x + sheetBox.width / 2;
    const startY = Math.min(
      Math.max(sheetBox.y + 40, 100),
      viewport.height - 120,
    );
    const scrollBeforeSwipe = await page.evaluate(() => window.scrollY);

    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: startX, y: startY }],
    });

    for (let step = 1; step <= 6; step += 1) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: startX, y: startY - step * 20 }],
      });
    }

    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });

    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(scrollBeforeSwipe);
    await expect(mainCell(page, 0)).toHaveAttribute(
      'data-character-id',
      secondId!,
    );
    await expect(mainCell(page, 1)).toHaveAttribute(
      'data-character-id',
      firstId!,
    );

    const dragSource = await centerOf(mainCell(page, 1));
    const dragTarget = await centerOf(mainCell(page, 0));
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: dragSource.x, y: dragSource.y }],
    });
    await page.waitForTimeout(320);

    for (let step = 1; step <= 8; step += 1) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          {
            x: dragSource.x + ((dragTarget.x - dragSource.x) * step) / 8,
            y: dragSource.y + ((dragTarget.y - dragSource.y) * step) / 8,
          },
        ],
      });
      await page.waitForTimeout(20);
    }

    await expect(mainCell(page, 0)).toHaveAttribute('data-drop-target', 'true');
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });

    await expect(mainCell(page, 0)).toHaveAttribute(
      'data-character-id',
      firstId!,
    );
    await expect(mainCell(page, 1)).toHaveAttribute(
      'data-character-id',
      secondId!,
    );
    await expect(secretCellForMainPosition(page, 1)).toHaveAttribute(
      'data-character-id',
      firstId!,
    );
    await expect(secretCellForMainPosition(page, 2)).toHaveAttribute(
      'data-character-id',
      secondId!,
    );
  });
});
