import { expect, test } from '@playwright/test';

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
  expect(errors).toEqual([]);
});
