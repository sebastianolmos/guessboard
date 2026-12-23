import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';

async function hasNoHorizontalOverflow(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      document.body.scrollWidth <= window.innerWidth,
  );
}

test('serves the Spanish GuessBoard shell at the site root', async ({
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

  await expect(page).toHaveTitle('GuessBoard');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'GuessBoard' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'GuessBoard' }).locator('svg'),
  ).toBeVisible();
  await expect(
    page.getByText(/^Crea tus propias hojas de personajes/i),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Proyecto', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/tu sesión solo vive en esta pestaña/i),
  ).toHaveCount(0);

  const navigation = page.getByRole('navigation', {
    name: 'Vistas de GuessBoard',
  });
  await expect(
    navigation.getByRole('button', { name: 'Personajes' }),
  ).toHaveAttribute('aria-current', 'step');
  await expect(
    navigation.getByRole('button', { name: 'Editar' }),
  ).toBeVisible();
  await expect(
    navigation.getByRole('button', { name: 'Lámina' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  await navigation.getByRole('button', { name: 'Lámina' }).click();
  await page.getByText('Cómo imprimir').click();
  await expect(
    page.getByRole('button', { name: 'Descargar calibración PDF' }),
  ).toBeVisible();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const url of requests) {
    expect(new URL(url).origin).toBe(origin);
  }
  expect(requests.some((url) => url.includes('/assets/'))).toBe(true);
  expect(requests.some((url) => url.includes('/fonts/'))).toBe(true);
  expect(errors).toEqual([]);

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'GuessBoard' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  expect(errors).toEqual([]);

  await page.setViewportSize({ width: 768, height: 1024 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  await page
    .getByRole('navigation', { name: 'Vistas de GuessBoard' })
    .getByRole('button', { name: 'Lámina' })
    .click();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
});

test('shows the compact A2 header, first creative action and accessible project menu at 1366 × 768', async ({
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
  await page.evaluate(() => document.fonts.ready);

  expect(
    await page.evaluate(
      () =>
        document.fonts.check('600 18px Fredoka') &&
        document.fonts.check('700 16px Nunito'),
    ),
  ).toBe(true);

  const header = page.locator('header');
  const headerBox = await header.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(headerBox!.height).toBeLessThanOrEqual(90);
  expect(headerBox!.height).toBeGreaterThanOrEqual(80);

  const brandLockup = await page
    .getByRole('heading', { level: 1, name: 'GuessBoard' })
    .locator('span')
    .first()
    .boundingBox();
  expect(brandLockup).not.toBeNull();
  expect(brandLockup!.width).toBeGreaterThanOrEqual(250);
  expect(brandLockup!.height).toBeGreaterThanOrEqual(52);

  const fileChoice = page.getByText('Elegir imágenes', { exact: true });
  const pasteButton = page.getByRole('button', {
    name: 'Pegar imagen',
  });
  await expect(fileChoice).toBeVisible();
  await expect(pasteButton).toBeVisible();
  const fileBox = await fileChoice.boundingBox();
  const pasteBox = await pasteButton.boundingBox();
  expect(fileBox).not.toBeNull();
  expect(pasteBox).not.toBeNull();
  expect(fileBox!.y + fileBox!.height).toBeLessThanOrEqual(768);
  expect(pasteBox!.y + pasteBox!.height).toBeLessThanOrEqual(768);
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const panel = page.getByRole('complementary', {
    name: 'Panel de personajes',
  });
  const panelBox = await panel.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(panelBox!.width).toBeGreaterThanOrEqual(290);
  expect(panelBox!.width).toBeLessThanOrEqual(300);
  const slotGrid = page.getByRole('list', {
    name: 'Personajes de la lámina',
  });
  expect(
    await slotGrid.evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    ),
  ).toBe(6);
  await expect(slotGrid.getByRole('listitem')).toHaveCount(24);
  const gridBox = await slotGrid.boundingBox();
  expect(gridBox).not.toBeNull();
  expect(gridBox!.y + gridBox!.height).toBeLessThanOrEqual(768);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    ),
  ).toBe(true);

  const projectInput = page.getByLabel('Elegir archivo de proyecto');
  expect(await projectInput.evaluate((element) => element.tabIndex)).toBe(-1);
  const projectTrigger = page.getByRole('button', {
    name: 'Proyecto',
    exact: true,
  });
  await projectTrigger.focus();
  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') ?? null,
    ),
  ).not.toBe('Elegir archivo de proyecto');

  await projectTrigger.click();
  const menu = page.getByRole('menu', { name: 'Proyecto' });
  await expect(menu).toBeVisible();
  await expect(
    menu.getByRole('menuitem', { name: 'Nueva lámina' }),
  ).toBeFocused();
  await expect(
    menu.getByRole('menuitem', { name: 'Guardar proyecto' }),
  ).toBeDisabled();
  await expect(
    menu.getByRole('menuitem', { name: 'Abrir proyecto' }),
  ).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Ayuda' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(projectTrigger).toBeFocused();

  await projectTrigger.click();
  await menu.getByRole('menuitem', { name: 'Ayuda' }).click();
  const helpDialog = page.getByRole('dialog', { name: 'Ayuda' });
  await expect(helpDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(helpDialog).toHaveCount(0);
  await expect(projectTrigger).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  await page.setViewportSize({ width: 1024, height: 768 });
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('downloads a one-page A4 landscape calibration PDF', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Lámina' }).click();
  await page.getByText('Cómo imprimir').click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar calibración PDF' }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe('guessboard-calibracion.pdf');
  const path = await download.path();
  expect(path).not.toBeNull();

  const bytes = await readFile(path!);
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(1);

  const pageSize = document.getPages()[0]!.getSize();
  expect(pageSize.width).toBeCloseTo((297 * 72) / 25.4, 2);
  expect(pageSize.height).toBeCloseTo((210 * 72) / 25.4, 2);

  await expect(
    page.getByText(/PDF descargado\. Imprímelo al 100 %/i),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
