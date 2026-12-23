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

function cardFor(page: Page, name: string) {
  return page.getByRole('article', { name, exact: true });
}

function extraFor(page: Page, name: string) {
  return page
    .getByRole('list', { name: 'Imágenes extra' })
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 4, name, exact: true }),
    });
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
  await expect(page.getByRole('textbox')).toHaveCount(0);
}

async function chooseMenuAction(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Acciones de ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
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

  await page.goto('/');
  await importImages(page, ['ana', 'bruno', 'carla']);
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Editar' }),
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
  const selectedList = page.getByRole('list', {
    name: 'Personajes seleccionados',
  });

  await expect(selectedList.getByRole('button')).toHaveCount(3);
  await expect(nameInput).toHaveValue('carla');
  await expect(page.getByText('Personaje 3 de 24')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Posición 3: carla' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Confirmar encuadre' }),
  ).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Tablero', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Tarjeta secreta', { exact: true }),
  ).toBeVisible();
  await nameInput.focus();
  await expect(nameInput).toBeFocused();
  const describedBy = await nameInput.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`#${describedBy}`)).toContainText(
    'Se usa en Tablero y Tarjeta secreta.',
  );

  await page.getByRole('button', { name: 'Posición 1: ana' }).click();
  await expect(nameInput).toHaveValue('ana');
  await expect(page.getByText('Personaje 1 de 24')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

  const rawName = '  José Peña  ';
  await nameInput.fill(rawName);
  await expect(nameInput).toHaveValue(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(secretLabel).toContainText('José Peña');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Posición 1: José Peña' }),
  ).toHaveAttribute('aria-pressed', 'true');

  const nextButton = page.getByRole('button', { name: 'Siguiente' });
  const previousButton = page.getByRole('button', { name: 'Anterior' });
  await nextButton.click();
  await expect(nextButton).toBeFocused();
  await expect(nameInput).toHaveValue('bruno');
  await expect(page.getByText('Personaje 2 de 24')).toBeVisible();
  await previousButton.click();
  await expect(nameInput).toHaveValue(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(page.getByText('Personaje 1 de 24')).toBeVisible();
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
  await expect(page.getByRole('alert')).toHaveText(
    'El nombre es muy largo. Prueba uno más corto.',
  );
  await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
  const issueThumbnail = page.getByRole('button', {
    name: `Posición 1: ${longName} (nombre por corregir)`,
  });
  await expect(issueThumbnail).toBeVisible();
  await expect(issueThumbnail).toHaveAttribute('aria-pressed', 'true');
  await expect(issueThumbnail.locator('svg')).toHaveCount(1);

  await nameInput.fill('   ');
  await expect(mainLabel).toContainText('Nombre vacío');
  await expect(secretLabel).toContainText('Nombre vacío');
  await expect(page.getByRole('alert')).toHaveText('Escribe un nombre.');

  await nameInput.fill('Ana 😀');
  await expect(mainLabel).toContainText('Caracteres no imprimibles');
  await expect(secretLabel).toContainText('Caracteres no imprimibles');
  await expect(page.getByRole('alert')).toHaveText(
    'Este símbolo no se puede imprimir: 😀. Prueba otro.',
  );

  await nameInput.fill(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(secretLabel).toContainText('José Peña');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(nameInput).toHaveAttribute('aria-invalid', 'false');
  await expect(
    page.getByRole('button', { name: 'Posición 1: José Peña' }),
  ).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Vistas de GuessBoard' });
  await nav.getByRole('button', { name: 'Personajes' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Tus personajes' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 4, name: 'José Peña' }),
  ).toBeVisible();

  await nav.getByRole('button', { name: 'Editar' }).click();
  await expect(nameInput).toHaveValue(rawName);
  await expect(mainLabel).toContainText('José Peña');
  await expect(secretLabel).toContainText('José Peña');
  await expect(page.getByRole('status')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  const mobileOrder = await page.evaluate(() => {
    const nameField = document.querySelector(
      'input[aria-label="Nombre completo"]',
    );
    const cropArea = document.querySelector('[aria-label^="Área de encuadre"]');
    const nameRect = nameField?.getBoundingClientRect();
    const cropRect = cropArea?.getBoundingClientRect();

    if (!nameRect || !cropRect) {
      throw new Error('Editor controls missing.');
    }

    return {
      nameTop: nameRect.top,
      cropTop: cropRect.top,
      viewportHeight: window.innerHeight,
    };
  });
  expect(mobileOrder.nameTop).toBeLessThan(mobileOrder.cropTop);
  expect(mobileOrder.cropTop).toBeLessThan(mobileOrder.viewportHeight);
  expect(errors).toEqual([]);
});

test('opens a blocked character in the editor with the name field focused', async ({
  page,
}) => {
  await page.goto('/');
  await importImages(page, ['foto']);
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
    .click();
  const longName = 'Alejandra Maximiliana de la Fuente';
  await page.getByLabel('Nombre completo').fill(longName);
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Lámina' })
    .click();
  await page.getByRole('button', { name: 'Lado rojo' }).click();
  await page
    .getByRole('button', { name: `Corregir a ${longName} en el Editor` })
    .click();

  const nameInput = page.getByRole('textbox', { name: 'Nombre completo' });
  await expect(nameInput).toBeVisible();
  await expect(nameInput).toBeFocused();
  await expect(nameInput).toHaveValue(longName);
  await expect(page.getByText('Personaje 1 de 24')).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: `Posición 1: ${longName} (nombre por corregir)`,
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  const inputBox = await nameInput.boundingBox();
  const viewport = page.viewportSize();
  expect(inputBox).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(inputBox!.y).toBeGreaterThanOrEqual(0);
  expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(
    viewport!.height + 0.5,
  );
});

test('renames card names inline with keyboard, blur, Escape, validation and preserved text paste', async ({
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
  await importImages(page, ['luna', 'sol']);

  const nameButton = cardFor(page, 'luna').getByRole('button', {
    name: 'luna',
    exact: true,
  });
  await nameButton.focus();
  await page.keyboard.press('Enter');
  const input = page.getByRole('textbox', { name: 'Nombre de luna' });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('luna');

  const pastePrevented = await input.evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array([1, 2, 3])], 'no.png', {
        type: 'image/png',
      }),
    );
    const event = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(pastePrevented).toBe(false);
  await expect(
    page
      .getByRole('list', { name: 'Personajes de la lámina' })
      .getByRole('article'),
  ).toHaveCount(2);

  await page.keyboard.press('Control+A');
  await page.keyboard.type('Luna Nueva');
  await page.keyboard.press('Enter');
  await expect(
    cardFor(page, 'Luna Nueva').getByRole('heading', {
      level: 4,
      name: 'Luna Nueva',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Luna Nueva', exact: true }),
  ).toBeFocused();

  await page.getByRole('button', { name: 'Luna Nueva', exact: true }).click();
  const escapeInput = page.getByRole('textbox', {
    name: 'Nombre de Luna Nueva',
  });
  await escapeInput.fill('Temporal');
  await escapeInput.press('Escape');
  await expect(
    cardFor(page, 'Luna Nueva').getByRole('heading', {
      level: 4,
      name: 'Luna Nueva',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Luna Nueva', exact: true }),
  ).toBeFocused();

  await page.getByRole('button', { name: 'sol', exact: true }).click();
  const blurInput = page.getByRole('textbox', { name: 'Nombre de sol' });
  await blurInput.fill('Sol');
  await blurInput.blur();
  await expect(
    cardFor(page, 'Sol').getByRole('heading', { level: 4, name: 'Sol' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Sol', exact: true }).click();
  const validationInput = page.getByRole('textbox', {
    name: 'Nombre de Sol',
  });
  await validationInput.fill('');
  await expect(page.getByText('Escribe un nombre.')).toBeVisible();
  await expect(validationInput).toHaveAttribute('aria-invalid', 'true');
  await validationInput.press('Escape');
  await expect(page.getByText('Escribe un nombre.')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sol', exact: true }).click();
  const longInput = page.getByRole('textbox', { name: 'Nombre de Sol' });
  await longInput.fill('Alejandra Maximiliana de la Fuente');
  await longInput.press('Enter');
  await expect(
    page.getByText('El nombre es muy largo. Prueba uno más corto.'),
  ).toBeVisible();

  await page
    .getByRole('button', {
      name: 'Alejandra Maximiliana de la Fuente',
      exact: true,
    })
    .click();
  const symbolInput = page.getByRole('textbox', {
    name: 'Nombre de Alejandra Maximiliana de la Fuente',
  });
  await symbolInput.fill('Ana 😀');
  await symbolInput.press('Enter');
  await expect(
    page.getByText('Este símbolo no se puede imprimir: 😀. Prueba otro.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Ana 😀', exact: true }).click();
  const fixedInput = page.getByRole('textbox', {
    name: 'Nombre de Ana 😀',
  });
  await fixedInput.fill('Sol');
  await fixedInput.press('Enter');
  await expect(page.getByText(/por corregir/)).toHaveCount(0);
  await expect(page.getByText('Escribe un nombre.')).toHaveCount(0);

  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Lámina' })
    .click();
  const sheet = page.getByTestId('sheet-preview');
  await expect(
    sheet
      .locator('[data-cell-kind="main"][data-cell-index="0"]')
      .locator('[data-role="label-text"]'),
  ).toHaveText('Luna Nueva');
  await expect(
    sheet
      .locator('[data-cell-kind="secret"][data-main-position="1"]')
      .locator('[data-role="label-text"]'),
  ).toHaveText('Luna Nueva');
  await expect(
    sheet
      .locator('[data-cell-kind="main"][data-cell-index="1"]')
      .locator('[data-role="label-text"]'),
  ).toHaveText('Sol');
  expect(errors).toEqual([]);
});

test('jumps through a partial selected list with previous and next', async ({
  page,
}) => {
  await page.goto('/');
  await importImages(page, ['uno', 'dos', 'tres']);
  await chooseMenuAction(page, 'tres', 'Quitar de la lámina');
  await chooseMenuAction(page, 'dos', 'Quitar de la lámina');
  await extraFor(page, 'dos')
    .getByRole('button', { name: 'Añadir a dos a la lámina' })
    .click();
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Editar' })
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
  await expect(page.getByText('Personaje 2 de 24')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Posición 2: dos' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/encuadre por confirmar/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeDisabled();

  await page.getByRole('button', { name: 'Anterior' }).click();
  await expect(nameInput).toHaveValue('uno');
  await expect(page.getByText('Personaje 1 de 24')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Posición 1: uno' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
});
