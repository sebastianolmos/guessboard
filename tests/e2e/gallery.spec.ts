import { expect, test, type Page } from '@playwright/test';

async function createImageBuffer(
  page: Page,
  mimeType: 'image/png' | 'image/jpeg',
  width: number,
  height: number,
  color: string,
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ mimeType, width, height, color }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('Canvas 2D context unavailable.');
      }

      context.fillStyle = color;
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL(mimeType, 0.9);
    },
    { mimeType, width, height, color },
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

function slotGrid(page: Page) {
  return page.getByRole('list', { name: 'Personajes de la lámina' });
}

function extrasList(page: Page) {
  return page.getByRole('list', { name: 'Imágenes extra' });
}

function slotAt(page: Page, position: number) {
  return slotGrid(page).locator(`[data-slot-position="${position}"]`);
}

function cardFor(page: Page, name: string) {
  return page.getByRole('article', { name, exact: true });
}

function extraFor(page: Page, name: string) {
  return extrasList(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 4, name, exact: true }),
    });
}

function selectionProgress(page: Page) {
  return page.getByRole('progressbar', {
    name: 'Personajes seleccionados',
  });
}

function viewNav(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

async function openCharacterMenu(page: Page, name: string) {
  await page.getByRole('button', { name: `Acciones de ${name}` }).click();
}

async function chooseCharacterMenuAction(
  page: Page,
  name: string,
  action: string,
) {
  await openCharacterMenu(page, name);
  await page.getByRole('menuitem', { name: action }).click();
}

async function importImages(
  page: Page,
  names: readonly string[],
  selectedAfter = Math.min(names.length, 24),
) {
  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  await page.locator('input[type="file"][multiple]').setInputFiles(
    names.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: png,
    })),
  );
  const imported = names.length;
  const status =
    imported === 1
      ? `Añadiste un personaje. Ya tienes ${selectedAfter} de 24.`
      : `Añadiste ${imported} personajes. Ya tienes ${selectedAfter} de 24.`;

  await expect(page.getByText(status)).toBeVisible({ timeout: 30_000 });
}

test('shows the empty panel, first paste, progress state and optional details', async ({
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

  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  await expect(page.getByText('0 de 24')).toBeVisible();
  await expect(page.getByText('Elige 24 personajes para jugar.')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Pega tu primera imagen' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Pegar imagen' }),
  ).toBeVisible();
  await expect(
    page.getByText('Elegir imágenes', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('También puedes usar Ctrl + V o arrastrar imágenes.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Seleccionar todos|Deseleccionar todos/ }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ver mi lámina' })).toHaveCount(
    0,
  );
  await expect(slotGrid(page).getByRole('listitem')).toHaveCount(24);
  await expect(
    page.getByRole('button', { name: 'Añadir imagen en la posición 1' }),
  ).toBeVisible();

  const firstBox = await page
    .getByRole('button', { name: 'Pegar imagen' })
    .boundingBox();
  const fileBox = await page
    .getByText('Elegir imágenes', { exact: true })
    .boundingBox();
  expect(firstBox).not.toBeNull();
  expect(fileBox).not.toBeNull();
  expect(firstBox!.y + firstBox!.height).toBeLessThanOrEqual(768);
  expect(fileBox!.y + fileBox!.height).toBeLessThanOrEqual(768);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([{ name: 'luna.png', mimeType: 'image/png', buffer: png }]);

  await expect(
    page.getByText('Añadiste un personaje. Ya tienes 1 de 24.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Tus personajes' }),
  ).toBeVisible();
  await expect(page.getByText('1 de 24', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Añadir imagen en la posición 2' }),
  ).toBeVisible();
  await expect(
    slotAt(page, 1).getByRole('heading', { level: 4, name: 'luna' }),
  ).toBeVisible();
  await expect(slotAt(page, 1).locator('[data-recent="true"]')).toHaveCount(1);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Ver mi lámina' }),
  ).toHaveAttribute('data-emphasis', 'secondary');
  await expect(
    page.getByText('60 × 40 px · PNG', { exact: true }),
  ).toBeHidden();
  await cardFor(page, 'luna').getByText('Detalles').click();
  await expect(
    cardFor(page, 'luna').getByText('60 × 40 px · PNG'),
  ).toBeVisible();
  await expect(slotAt(page, 1).locator('[data-recent="true"]')).toHaveCount(0, {
    timeout: 5_000,
  });

  const gridColumns = await slotGrid(page).evaluate(
    (element) =>
      getComputedStyle(element).gridTemplateColumns.split(' ').length,
  );
  expect(gridColumns).toBe(6);

  const progressNames = Array.from(
    { length: 10 },
    (_, index) => `personaje-${String(index + 2).padStart(2, '0')}`,
  );
  const progressPng = await createImageBuffer(
    page,
    'image/png',
    60,
    40,
    '#2563eb',
  );
  await page.locator('input[type="file"][multiple]').setInputFiles(
    progressNames.map((name) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: progressPng,
    })),
  );
  await expect(
    page.getByText('Añadiste 10 personajes. Ya tienes 11 de 24.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('11 de 24', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Añadir imagen en la posición 12' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Ver mi lámina' }),
  ).toHaveAttribute('data-emphasis', 'secondary');
  expect(errors).toEqual([]);
});

test('imports mixed batches and drops, then retains state across views', async ({
  page,
}) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  page.on('request', (request) => {
    requests.push(request.url());
  });

  await page.goto('/');
  const origin = new URL(page.url()).origin;

  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  const jpeg = await createImageBuffer(page, 'image/jpeg', 80, 50, '#2563eb');
  const corrupt = Buffer.concat([
    png.subarray(0, 8),
    Buffer.from('esto no es una imagen'),
  ]);

  await page.locator('input[type="file"][multiple]').setInputFiles([
    { name: 'roja.png', mimeType: 'image/png', buffer: png },
    { name: 'azul.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    { name: 'rota.png', mimeType: 'image/png', buffer: corrupt },
    { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') },
  ]);

  await expect(
    page.getByText('Se añadieron 2 imágenes. No pudimos abrir 2.'),
  ).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '2');
  await expect(slotGrid(page).getByRole('heading', { level: 4 })).toHaveText([
    'roja',
    'azul',
  ]);
  await expect(page.getByText('2 imágenes con error')).toBeVisible();
  await expect(page.getByText('rota.png', { exact: true })).toBeVisible();
  await expect(page.getByText('notas.txt', { exact: true })).toBeVisible();
  await expect(page.getByText(/No se pudo leer la imagen/)).toBeVisible();
  await expect(page.getByText(/Formato no compatible/)).toBeVisible();

  const galleryImages = page.locator('img');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('img')).every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
  expect(await galleryImages.count()).toBe(2);

  await slotGrid(page).evaluate(
    (element, { bytes, name }) => {
      const file = new File([new Uint8Array(bytes)], name, {
        type: 'image/png',
      });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      element.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }),
      );
    },
    { bytes: Array.from(png), name: 'soltada.png' },
  );

  await expect(
    page.getByText('Añadiste un personaje. Ya tienes 3 de 24.'),
  ).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(page.getByText('3 de 24', { exact: true })).toBeVisible();
  await expect(
    slotAt(page, 3).getByRole('heading', { level: 4, name: 'soltada' }),
  ).toBeVisible();

  await viewNav(page).getByRole('button', { name: 'Editar' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();
  await expect(page.getByText('Personaje 3 de 24')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Posición 3: soltada' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Personaje activo:')).toHaveCount(0);

  await viewNav(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  await expect(
    page.getByText('3 de 24 personajes seleccionados'),
  ).toBeVisible();
  await page.getByText('Cómo imprimir').click();
  await expect(
    page.getByRole('button', { name: 'Descargar calibración PDF' }),
  ).toBeVisible();

  await viewNav(page).getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Tus personajes' }),
  ).toBeFocused();
  await expect(slotAt(page, 1)).toContainText('roja');
  await expect(slotAt(page, 2)).toContainText('azul');
  await expect(page.locator('img')).toHaveCount(3);

  await page.setViewportSize({ width: 768, height: 1024 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  for (const url of requests) {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      expect(new URL(url).origin).toBe(origin);
    }
  }
  expect(errors).toEqual([]);
});

test('fills 24 positions with 24 rapid generic pastes without extra clicks', async ({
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
  await page.addInitScript(() => {
    const original = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((
      source: ImageBitmapSource,
      options?: ImageBitmapOptions,
    ) =>
      new Promise<ImageBitmap>((resolve, reject) => {
        setTimeout(() => {
          original(source, options).then(resolve, reject);
        }, 15);
      })) as typeof window.createImageBitmap;
  });

  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  const prevented = await page.evaluate(
    ({ bytes }) => {
      const results: boolean[] = [];

      for (let index = 0; index < 24; index += 1) {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([new Uint8Array(bytes)], 'image.png', {
            type: 'image/png',
          }),
        );
        const event = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: transfer,
        });
        document.body.dispatchEvent(event);
        results.push(event.defaultPrevented);
      }

      return results;
    },
    { bytes: Array.from(png) },
  );

  expect(prevented.every(Boolean)).toBe(true);
  await expect(
    page.getByText('Añadiste 24 personajes. Ya tienes 24 de 24.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');
  await expect(page.getByText('24 de 24', { exact: true })).toBeVisible();
  await expect(slotGrid(page).getByRole('heading', { level: 4 })).toHaveText(
    Array.from({ length: 24 }, (_, index) => `Personaje ${index + 1}`),
  );
  await expect(
    slotGrid(page).locator('article[data-recent="true"]'),
  ).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Ver mi lámina' }),
  ).toHaveAttribute('data-emphasis', 'primary');
  await expect(
    page.getByRole('button', { name: 'Añadir todos los extras' }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('keeps overflow in extras, swaps deliberately at capacity and retains identity and framing', async ({
  page,
}) => {
  test.setTimeout(90_000);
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
  const names = Array.from(
    { length: 25 },
    (_, index) => `p${String(index + 1).padStart(2, '0')}`,
  );
  await importImages(page, names);

  await expect(
    page.getByRole('heading', { level: 3, name: 'Imágenes extra (1)' }),
  ).toBeVisible();
  await expect(extraFor(page, 'p25')).toBeVisible();
  await expect(slotGrid(page).getByRole('heading', { level: 4 })).toHaveCount(
    24,
  );
  await expect(slotAt(page, 24)).toContainText('p24');
  await expect(
    page.getByRole('button', { name: 'Ver mi lámina' }),
  ).toHaveAttribute('data-emphasis', 'primary');

  await chooseCharacterMenuAction(page, 'p01', 'Editar personaje');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();
  await page.getByLabel('Nombre completo').fill('José Peña');
  await page.getByLabel('Zoom').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await viewNav(page).getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Tus personajes' }),
  ).toBeFocused();

  await extraFor(page, 'p25')
    .getByRole('button', { name: 'Cambiar a p25 en la lámina' })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?',
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('dejar sitio a «p25»');
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(extraFor(page, 'p25')).toBeVisible();
  await expect(slotAt(page, 1)).toContainText('José Peña');

  await extraFor(page, 'p25')
    .getByRole('button', { name: 'Cambiar a p25 en la lámina' })
    .click();
  const reopened = page.getByRole('dialog', {
    name: 'Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?',
  });
  await reopened
    .getByRole('button', { name: 'Sustituir a José Peña en la posición 1' })
    .click();

  await expect(dialog).toHaveCount(0);
  await expect(slotAt(page, 1)).toContainText('p25');
  await expect(
    page.getByText(
      '«p25» ocupa la posición 1 y «José Peña» pasa a Imágenes extra.',
    ),
  ).toBeVisible();
  await expect(extraFor(page, 'José Peña')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Acciones de p25' }),
  ).toBeFocused();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');

  await chooseCharacterMenuAction(page, 'p02', 'Quitar de la lámina');
  await expect(extraFor(page, 'p02')).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '23');
  await expect(
    page.getByRole('button', { name: 'Añadir imagen en la posición 2' }),
  ).toBeVisible();

  await extraFor(page, 'José Peña')
    .getByRole('button', { name: 'Añadir a José Peña a la lámina' })
    .click();
  await expect(slotAt(page, 2)).toContainText('José Peña');
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');
  await expect(extraFor(page, 'José Peña')).toHaveCount(0);

  await cardFor(page, 'José Peña')
    .getByRole('button', { name: 'Abrir José Peña en Editar' })
    .click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('José Peña');
  await expect(page.getByLabel('Zoom')).toHaveValue('1.2');
  expect(errors).toEqual([]);
});

test('keeps extras compact, supports contextual bulk actions and preserves responsive slot order', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const names = Array.from(
    { length: 26 },
    (_, index) => `p${String(index + 1).padStart(2, '0')}`,
  );
  await importImages(page, names);

  await expect(
    page.getByRole('heading', { level: 3, name: 'Imágenes extra (2)' }),
  ).toBeVisible();
  const extrasBox = await extrasList(page).boundingBox();
  expect(extrasBox).not.toBeNull();
  expect(extrasBox!.height).toBeLessThanOrEqual(160);

  await chooseCharacterMenuAction(page, 'p01', 'Quitar de la lámina');
  await chooseCharacterMenuAction(page, 'p02', 'Quitar de la lámina');
  await expect(
    page.getByRole('button', { name: 'Añadir todos los extras' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Quitar todos de la lámina' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Quitar todos de la lámina' }).click();
  const bulkDialog = page.getByRole('alertdialog', {
    name: '¿Quitar todos de la lámina?',
  });
  await expect(bulkDialog).toContainText(
    'Se moverán 22 personajes a Imágenes extra y conservarán su nombre y encuadre. Las posiciones quedarán libres.',
  );
  await bulkDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(bulkDialog).toHaveCount(0);
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '22');

  await page.getByRole('button', { name: 'Quitar todos de la lámina' }).click();
  await bulkDialog.getByRole('button', { name: 'Quitar todos' }).click();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '0');
  await expect(
    page.getByRole('heading', { level: 3, name: 'Imágenes extra (26)' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Quitar todos de la lámina' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Añadir imagen en la posición 1' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Añadir todos los extras' }).click();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');
  await expect(
    page.getByRole('heading', { level: 3, name: 'Imágenes extra (2)' }),
  ).toBeVisible();
  await expect(slotGrid(page).getByRole('heading', { level: 4 })).toHaveCount(
    24,
  );
  const headingOrderBeforeResize = await slotGrid(page)
    .getByRole('heading', { level: 4 })
    .allTextContents();

  await page.setViewportSize({ width: 1366, height: 768 });
  expect(
    await slotGrid(page).evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    ),
  ).toBe(6);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    ),
  ).toBe(true);

  await page.setViewportSize({ width: 1024, height: 768 });
  expect(
    await slotGrid(page).evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    ),
  ).toBe(5);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  await page.setViewportSize({ width: 768, height: 1024 });
  expect(
    await slotGrid(page).evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    ),
  ).toBe(4);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  await page.setViewportSize({ width: 500, height: 844 });
  expect(
    await slotGrid(page).evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    ),
  ).toBe(3);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await slotGrid(page).evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    ),
  ).toBe(2);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  await expect(slotGrid(page).getByRole('heading', { level: 4 })).toHaveText(
    headingOrderBeforeResize,
  );
});

test('rolls back failed replacement, commits valid replacement and confirms removal for board and extra cards', async ({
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
  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  const jpeg = await createImageBuffer(page, 'image/jpeg', 90, 50, '#2563eb');
  const corrupt = Buffer.concat([
    png.subarray(0, 8),
    Buffer.from('reemplazo roto'),
  ]);

  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([
      { name: 'original.png', mimeType: 'image/png', buffer: png },
    ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'original' }),
  ).toBeVisible();
  await expect(slotAt(page, 1)).toContainText('original');

  await cardFor(page, 'original').getByText('Detalles').click();
  await expect(page.getByText('60 × 40 px · PNG')).toBeVisible();

  await page.getByLabel('Cambiar imagen de original').setInputFiles({
    name: 'rota.png',
    mimeType: 'image/png',
    buffer: corrupt,
  });
  await expect(page.getByRole('alert')).toContainText(
    'No se pudo leer la imagen',
  );
  await expect(page.getByText('60 × 40 px · PNG')).toBeVisible();
  await expect(slotAt(page, 1)).toContainText('original');

  await openCharacterMenu(page, 'original');
  await expect(
    page.getByRole('menuitem', { name: 'Editar personaje' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Acciones de original' }),
  ).toBeFocused();
  await expect(page.getByRole('menu')).toHaveCount(0);

  await page
    .getByLabel('Cambiar imagen de original')
    .setInputFiles({ name: 'nueva.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect(page.getByText('90 × 50 px · JPEG')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(slotAt(page, 1)).toContainText('original');
  await expect(
    page.getByRole('img', { name: 'Miniatura de original' }),
  ).toBeVisible();

  await chooseCharacterMenuAction(
    page,
    'original',
    'Eliminar de la biblioteca',
  );
  const cancelDialog = page.getByRole('alertdialog');
  await expect(cancelDialog).toBeVisible();
  await expect(
    cancelDialog.getByRole('button', { name: 'Cancelar' }),
  ).toBeFocused();
  await cancelDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 4, name: 'original' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Acciones de original' }),
  ).toBeFocused();

  await chooseCharacterMenuAction(
    page,
    'original',
    'Eliminar de la biblioteca',
  );
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Eliminar personaje' })
    .click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 4, name: 'original' }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('moves focus predictably after extra removal and keeps a stable target during replacement', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((
      source: ImageBitmapSource,
      options?: ImageBitmapOptions,
    ) =>
      new Promise<ImageBitmap>((resolve, reject) => {
        setTimeout(() => {
          original(source, options).then(resolve, reject);
        }, 300);
      })) as typeof window.createImageBitmap;
  });

  await page.goto('/');
  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  const jpeg = await createImageBuffer(page, 'image/jpeg', 80, 50, '#2563eb');

  await page.locator('input[type="file"][multiple]').setInputFiles([
    { name: 'uno.png', mimeType: 'image/png', buffer: png },
    { name: 'dos.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'uno' }),
  ).toBeVisible();

  await chooseCharacterMenuAction(page, 'uno', 'Quitar de la lámina');
  await expect(extraFor(page, 'uno')).toBeVisible();
  await chooseCharacterMenuAction(page, 'uno', 'Eliminar de la biblioteca');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Eliminar personaje' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Acciones de dos' }),
  ).toBeFocused();

  const replaceInput = page.getByLabel('Cambiar imagen de dos');
  await replaceInput.focus();
  await replaceInput.setInputFiles({
    name: 'nueva.jpg',
    mimeType: 'image/jpeg',
    buffer: jpeg,
  });
  await expect(
    page.getByRole('button', { name: 'Acciones de dos' }),
  ).toBeFocused();
});

test('keeps slot order, optional details and progressive disclosure across view navigation', async ({
  page,
}) => {
  await page.goto('/');
  const names = ['ana', 'bruno', 'carla'];
  await importImages(page, names);

  await expect(slotGrid(page).getByRole('heading', { level: 4 })).toHaveText(
    names,
  );
  await expect(
    page.getByRole('heading', { level: 3, name: /^Imágenes extra/ }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Abrir bruno en Editar' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('bruno');
});
