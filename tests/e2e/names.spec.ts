import { expect, test, type Page } from '@playwright/test';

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

test('edits and preserves full names with fit feedback across navigation', async ({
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
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editor' })
    .click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editor' }),
  ).toBeFocused();

  const nameInput = page.getByRole('textbox', { name: 'Nombre completo' });
  const mainLabel = page.getByRole('group', {
    name: 'Etiqueta principal',
    exact: true,
  });
  const secretLabel = page.getByRole('group', {
    name: 'Etiqueta secreta',
    exact: true,
  });
  const readyProgress = page.getByRole('progressbar', {
    name: 'Personajes listos',
  });
  const selectedList = page.getByRole('list', {
    name: 'Personajes seleccionados',
  });

  await expect(selectedList.getByRole('button')).toHaveCount(3);
  await expect(nameInput).toHaveValue('carla');
  await expect(readyProgress).toHaveAttribute('aria-valuenow', '3');
  await expect(page.getByText('3 de 24 listos')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Confirmar encuadre' }),
  ).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  await nameInput.focus();
  await expect(nameInput).toBeFocused();
  const describedBy = await nameInput.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`#${describedBy}`)).toContainText(
    'Ajuste de las etiquetas',
  );

  await page.getByRole('button', { name: 'Posición 1: ana' }).click();
  await expect(nameInput).toHaveValue('ana');
  await expect(page.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

  const rawName = '  José Peña  ';
  await nameInput.fill(rawName);
  await expect(nameInput).toHaveValue(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(secretLabel).toContainText('José Peña');
  await expect(page.getByText(/^Etiqueta principal: cabe/)).toBeVisible();
  await expect(page.getByText(/^Etiqueta secreta: cabe/)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Encuadre de José Peña' }),
  ).toBeVisible();

  await expect(readyProgress).toHaveAttribute('aria-valuenow', '3');
  await expect(page.getByText('3 de 24 listos')).toBeVisible();

  const nextButton = page.getByRole('button', { name: 'Siguiente' });
  const previousButton = page.getByRole('button', { name: 'Anterior' });
  await nextButton.click();
  await expect(nextButton).toBeFocused();
  await expect(nameInput).toHaveValue('bruno');
  await expect(
    page.getByRole('heading', { name: 'Encuadre de bruno' }),
  ).toBeVisible();
  await previousButton.click();
  await expect(nameInput).toHaveValue(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(page.getByRole('status')).toHaveCount(0);

  await page.getByRole('button', { name: 'Posición 3: carla' }).click();
  await expect(nameInput).toHaveValue('carla');
  await page.getByRole('button', { name: 'Posición 1: José Peña' }).click();
  await expect(nameInput).toHaveValue(rawName);

  const longName = 'Alejandra Maximiliana de la Fuente';
  await nameInput.fill(longName);
  await expect(nameInput).toHaveValue(longName);
  await expect(mainLabel).toContainText('No cabe en la etiqueta');
  await expect(secretLabel).toContainText('No cabe en la etiqueta');
  await expect(mainLabel).not.toContainText(longName);
  await expect(
    page.getByText(/^Etiqueta principal: No cabe en la etiqueta principal/),
  ).toBeVisible();
  await expect(readyProgress).toHaveAttribute('aria-valuenow', '2');
  await expect(
    page.getByText('Hay 1 nombre por corregir en las etiquetas.'),
  ).toBeVisible();

  await nameInput.fill('   ');
  await expect(mainLabel).toContainText('Nombre vacío');
  await expect(secretLabel).toContainText('Nombre vacío');

  await nameInput.fill('Ana 😀');
  await expect(mainLabel).toContainText('Caracteres no imprimibles');
  await expect(secretLabel).toContainText('Caracteres no imprimibles');

  await nameInput.fill(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(secretLabel).toContainText('José Peña');
  await expect(readyProgress).toHaveAttribute('aria-valuenow', '3');

  const nav = page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
  await nav.getByRole('button', { name: 'Galería' }).click();
  await expect(
    page.getByRole('heading', { level: 4, name: 'José Peña' }),
  ).toBeVisible();

  await nav.getByRole('button', { name: 'Editor' }).click();
  await expect(nameInput).toHaveValue(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(secretLabel).toContainText('José Peña');
  await expect(page.getByRole('status')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('jumps through a partial selected list with previous and next', async ({
  page,
}) => {
  await page.goto('/guessboard/');
  await importImages(page, ['uno', 'dos', 'tres']);
  await page.getByRole('button', { name: 'Seleccionar a uno' }).click();
  await page.getByRole('button', { name: 'Seleccionar a dos' }).click();
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editor' })
    .click();

  const nameInput = page.getByRole('textbox', { name: 'Nombre completo' });
  const selectedList = page.getByRole('list', {
    name: 'Personajes seleccionados',
  });

  await expect(selectedList.getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Posición 3:/ })).toHaveCount(
    0,
  );
  await expect(nameInput).toHaveValue('dos');
  await expect(
    page.getByRole('progressbar', { name: 'Personajes listos' }),
  ).toHaveAttribute('aria-valuetext', '2 de 24 personajes listos');
  await expect(
    page.getByText('2 de 24 personajes seleccionados'),
  ).toBeVisible();
  await expect(
    page.getByText('Faltan 22 personajes por seleccionar en la Galería.'),
  ).toBeVisible();
  await expect(page.getByText(/encuadre por confirmar/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeDisabled();

  await page.getByRole('button', { name: 'Anterior' }).click();
  await expect(nameInput).toHaveValue('uno');
  await expect(page.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
});
