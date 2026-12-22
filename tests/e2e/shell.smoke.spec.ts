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

test('serves the Spanish GuessBoard shell beneath /guessboard/', async ({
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

  await page.goto('/guessboard/');

  await expect(page).toHaveTitle('GuessBoard');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'GuessBoard' }),
  ).toBeVisible();
  await expect(
    page.getByText(/^Crea tus propias hojas de personajes/i),
  ).toBeVisible();

  const navigation = page.getByRole('navigation', {
    name: 'Vistas de GuessBoard',
  });
  await expect(
    navigation.getByRole('button', { name: 'Galería' }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(
    navigation.getByRole('button', { name: 'Editor' }),
  ).toBeVisible();
  await expect(
    navigation.getByRole('button', { name: 'Lámina' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Galería' }),
  ).toBeVisible();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  await navigation.getByRole('button', { name: 'Lámina' }).click();
  await expect(
    page.getByRole('button', { name: 'Descargar calibración PDF' }),
  ).toBeVisible();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const url of requests) {
    expect(new URL(url).origin).toBe(origin);
  }
  expect(requests.some((url) => url.includes('/guessboard/assets/'))).toBe(
    true,
  );
  expect(errors).toEqual([]);

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'GuessBoard' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Galería' }),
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

  await page.goto('/guessboard/');
  await page.getByRole('button', { name: 'Lámina' }).click();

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
