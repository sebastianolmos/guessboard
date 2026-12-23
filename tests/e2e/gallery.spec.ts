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

function library(page: Page) {
  return page.getByRole('list', { name: 'Biblioteca de imágenes' });
}

function selectionProgress(page: Page) {
  return page.getByRole('progressbar', {
    name: 'Personajes seleccionados',
  });
}

function viewNav(page: Page) {
  return page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
}

test('imports mixed batches and drops, then retains selection across views', async ({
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
    page.getByText('Importación terminada: 2 añadidas, 2 con error.'),
  ).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '2');
  await expect(library(page).getByRole('listitem')).toHaveCount(2);
  await expect(page.getByText('rota.png', { exact: true })).toBeVisible();
  await expect(page.getByText('notas.txt', { exact: true })).toBeVisible();
  await expect(page.getByText(/No se pudo leer la imagen/)).toBeVisible();
  await expect(page.getByText(/Formato no compatible/)).toBeVisible();

  const galleryImages = page.locator('img');
  await expect(galleryImages).toHaveCount(2);
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('img')).every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );

  const dropzone = page.getByRole('group', { name: 'Añadir imágenes' });
  await dropzone.evaluate(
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
    page.getByRole('heading', { level: 4, name: 'soltada' }),
  ).toBeVisible();
  await expect(
    page.getByText('Importación terminada: 1 añadida.'),
  ).toBeVisible();
  await expect(library(page).getByRole('listitem')).toHaveCount(3);
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(page.getByText('3 de 24')).toBeVisible();

  await viewNav(page).getByRole('button', { name: 'Editar' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
  ).toBeFocused();
  await expect(
    page.getByText('3 de 24 personajes seleccionados'),
  ).toBeVisible();
  await expect(page.getByText(/Personaje activo:/)).toContainText('soltada');

  await viewNav(page).getByRole('button', { name: 'Lámina' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lámina' }),
  ).toBeFocused();
  await expect(
    page.getByText('3 de 24 personajes seleccionados'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Descargar calibración PDF' }),
  ).toBeVisible();

  await viewNav(page).getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Personajes' }),
  ).toBeFocused();
  await expect(
    page.getByRole('button', { name: 'Deseleccionar a roja' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Deseleccionar a azul' }),
  ).toBeVisible();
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

test('shows the newest import first and selects or deselects all characters', async ({
  page,
}) => {
  await page.goto('/');
  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');
  const input = page.locator('input[type="file"][multiple]');

  await input.setInputFiles([
    { name: 'primera.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'primera' }),
  ).toBeVisible();
  await input.setInputFiles([
    { name: 'segunda.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'segunda' }),
  ).toBeVisible();

  await expect(library(page).getByRole('heading', { level: 4 })).toHaveText([
    'segunda',
    'primera',
  ]);

  const selectAll = page.getByRole('button', {
    name: 'Seleccionar todos',
    exact: true,
  });
  const deselectAll = page.getByRole('button', {
    name: 'Deseleccionar todos',
    exact: true,
  });

  const segundaCard = library(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 4, name: 'segunda' }),
    });
  const primeraCard = library(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 4, name: 'primera' }),
    });

  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '2');
  await expect(
    primeraCard.getByText('Seleccionado · posición 1'),
  ).toBeVisible();
  await expect(
    segundaCard.getByText('Seleccionado · posición 2'),
  ).toBeVisible();
  await expect(selectAll).toBeDisabled();
  await expect(deselectAll).toBeEnabled();

  await deselectAll.click();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '0');
  await expect(segundaCard.getByText('Sin seleccionar')).toBeVisible();
  await expect(primeraCard.getByText('Sin seleccionar')).toBeVisible();
  await expect(selectAll).toBeEnabled();
  await expect(deselectAll).toBeDisabled();

  await selectAll.click();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '2');
  await expect(
    segundaCard.getByText('Seleccionado · posición 1'),
  ).toBeVisible();
  await expect(
    primeraCard.getByText('Seleccionado · posición 2'),
  ).toBeVisible();
  await expect(selectAll).toBeDisabled();
  await expect(deselectAll).toBeEnabled();
});

test('imports more than 24 images and enforces the 24 selection limit', async ({
  page,
}) => {
  await page.goto('/');
  const png = await createImageBuffer(page, 'image/png', 64, 48, '#16a34a');
  const files = Array.from({ length: 26 }, (_, index) => ({
    name: `personaje-${String(index + 1).padStart(2, '0')}.png`,
    mimeType: 'image/png',
    buffer: png,
  }));

  await page.locator('input[type="file"][multiple]').setInputFiles(files);
  await expect(
    page.getByText('Importación terminada: 26 añadidas.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(library(page).getByRole('listitem')).toHaveCount(26);

  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');
  await expect(page.getByText('24 de 24')).toBeVisible();
  await expect(page.getByText(/Has alcanzado el límite de 24/)).toBeVisible();

  const card25 = library(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 4, name: 'personaje-25' }),
    });
  await expect(card25.getByText('Sin seleccionar')).toBeVisible();
  await expect(
    page
      .getByRole('listitem')
      .filter({
        has: page.getByRole('heading', { level: 4, name: 'personaje-01' }),
      })
      .getByText('Seleccionado · posición 1'),
  ).toBeVisible();

  await page
    .getByRole('button', { name: 'Seleccionar a personaje-25' })
    .click();
  await expect(page.getByRole('alert')).toHaveText(
    'Ya hay 24 personajes seleccionados. Deselecciona uno antes de añadir otro.',
  );

  await expect(card25.getByText('Sin seleccionar')).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');

  await page
    .getByRole('button', { name: 'Deseleccionar a personaje-01' })
    .click();
  await page
    .getByRole('button', { name: 'Seleccionar a personaje-25' })
    .click();
  await expect(card25.getByText('Seleccionado · posición 1')).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');

  await expect(page.getByText(/Hay más de 24 imágenes/)).toBeVisible();
  const bulkSelect = page.getByRole('button', {
    name: 'Seleccionar últimos 24',
  });
  await expect(bulkSelect).toBeVisible();

  await page.getByRole('button', { name: 'Deseleccionar todos' }).click();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '0');

  await bulkSelect.click();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');
  await expect(bulkSelect).toBeDisabled();
});

test('rolls back failed replacement, commits valid replacement and confirms selected removal', async ({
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
  await expect(
    library(page).getByText('Seleccionado · posición 1'),
  ).toBeVisible();

  await page.getByLabel('Reemplazar imagen de original').setInputFiles({
    name: 'rota.png',
    mimeType: 'image/png',
    buffer: corrupt,
  });
  await expect(page.getByRole('alert')).toContainText(
    'No se pudo leer la imagen',
  );
  await expect(page.getByText('60 × 40 px · PNG')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Deseleccionar a original' }),
  ).toBeVisible();

  await page
    .getByLabel('Reemplazar imagen de original')
    .setInputFiles({ name: 'nueva.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect(page.getByText('90 × 50 px · JPEG')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    library(page).getByText('Seleccionado · posición 1'),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Miniatura de original' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Eliminar a original' }).click();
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

  await page.getByRole('button', { name: 'Eliminar a original' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Eliminar personaje' })
    .click();

  await expect(page.getByText('Tu galería está vacía')).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '0');
  await expect(library(page)).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('keeps keyboard focus on a neighbor after removing an unselected card', async ({
  page,
}) => {
  await page.goto('/');
  const png = await createImageBuffer(page, 'image/png', 60, 40, '#dc2626');

  await page.locator('input[type="file"][multiple]').setInputFiles([
    { name: 'uno.png', mimeType: 'image/png', buffer: png },
    { name: 'dos.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'uno' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Deseleccionar a uno' }).click();

  const removeUno = page.getByRole('button', { name: 'Eliminar a uno' });
  await removeUno.focus();
  await removeUno.press('Enter');

  await expect(
    page.getByRole('heading', { level: 4, name: 'uno' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Eliminar a dos' }),
  ).toBeFocused();

  // The last card moves focus to the library header instead of <body>.
  await page.getByRole('button', { name: 'Deseleccionar a dos' }).click();
  const removeDos = page.getByRole('button', { name: 'Eliminar a dos' });
  await removeDos.focus();
  await removeDos.press('Enter');

  await expect(page.getByText('Tu galería está vacía')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Biblioteca' }),
  ).toBeFocused();
});

test('keeps a stable focus target while a replacement decodes', async ({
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

  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles([
      { name: 'original.png', mimeType: 'image/png', buffer: png },
    ]);
  await expect(
    page.getByRole('heading', { level: 4, name: 'original' }),
  ).toBeVisible();

  const replaceInput = page.getByLabel('Reemplazar imagen de original');
  await replaceInput.focus();
  await replaceInput.setInputFiles({
    name: 'nueva.jpg',
    mimeType: 'image/jpeg',
    buffer: jpeg,
  });

  await expect(
    page.getByRole('button', { name: 'Deseleccionar a original' }),
  ).toBeFocused();
  await expect(page.getByText('80 × 50 px · JPEG')).toBeVisible();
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
    page.getByRole('heading', { level: 2, name: 'Personajes' }),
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
    page.getByText('Importación terminada: 24 añadidas.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '24');
  await expect(page.getByText('24 de 24')).toBeVisible();
  await expect(library(page).getByRole('listitem')).toHaveCount(24);
  await expect(library(page).getByRole('heading', { level: 4 })).toHaveText(
    Array.from({ length: 24 }, (_, index) => `Personaje ${24 - index}`),
  );
  await expect(
    library(page).getByText(/^Seleccionado · posición \d+$/),
  ).toHaveCount(24);
  await expect(
    library(page)
      .getByRole('listitem')
      .filter({
        has: page.getByRole('heading', {
          level: 4,
          name: 'Personaje 1',
          exact: true,
        }),
      })
      .getByText('Seleccionado · posición 1', { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
