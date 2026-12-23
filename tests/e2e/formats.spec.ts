import { expect, test, type Page } from '@playwright/test';

// Synthetic 4x2 AVIF (left half opaque red, right half transparent).
const AVIF_BASE64 =
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAGGbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAACxpbG9jAAAAAEQAAAIAAQAAAAEAAAHIAAAALQACAAAAAQAAAa4AAAAaAAAAQmlpbmYAAAAAAAIAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAABppbmZlAgAAAAACAABhdjAxQWxwaGEAAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAADDaXBycAAAAJ1pcGNvAAAAFGlzcGUAAAAAAAAABAAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAAA5waXhpAAAAAAEIAAAADGF2MUOBABwAAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAeaXBtYQAAAAAAAAACAAEEAQKDBAACBAEFhgcAAABPbWRhdBIACgUYBDsKgDIPFkAYYQDtnjDxZ26oZsmAEgAKCBgEO0QENBoQMh8Xh4eGIYSSSSZVVQAA9m6SLe8fhd8JZnSX412Ji3Ig';

async function createCanvasImage(
  page: Page,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  width: number,
  height: number,
  pattern: 'solid-blue' | 'half-red-blue' | 'half-red-transparent',
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ mimeType, width, height, pattern }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      if (pattern !== 'half-red-transparent') {
        const context = canvas.getContext('2d');

        if (!context) {
          throw new Error('Canvas 2D context unavailable.');
        }

        if (pattern === 'solid-blue') {
          context.fillStyle = '#2563eb';
          context.fillRect(0, 0, width, height);
        } else {
          context.fillStyle = '#dc2626';
          context.fillRect(0, 0, width / 2, height);
          context.fillStyle = '#2563eb';
          context.fillRect(width / 2, 0, width / 2, height);
        }
      } else {
        const context = canvas.getContext('2d');

        if (!context) {
          throw new Error('Canvas 2D context unavailable.');
        }

        context.fillStyle = '#dc2626';
        context.fillRect(0, 0, width / 2, height);
      }

      return canvas.toDataURL(mimeType, 0.95);
    },
    { mimeType, width, height, pattern },
  );
  const encoded = dataUrl.split(',')[1];

  if (!encoded) {
    throw new Error('Image data URL was empty.');
  }

  return Buffer.from(encoded, 'base64');
}

function addExifOrientation6(jpeg: Buffer): Buffer {
  const app1 = Buffer.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49,
    0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x12, 0x01, 0x03, 0x00,
    0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);

  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

function createBmp(
  width: number,
  height: number,
  color: readonly [number, number, number],
): Buffer {
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelSize = rowSize * height;
  const fileSize = 54 + pixelSize;
  const buffer = Buffer.alloc(fileSize);
  const [red, green, blue] = color;

  buffer.write('BM', 0, 'ascii');
  buffer.writeUInt32LE(fileSize, 2);
  buffer.writeUInt32LE(54, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18);
  buffer.writeInt32LE(height, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(24, 28);
  buffer.writeUInt32LE(pixelSize, 34);
  buffer.writeInt32LE(2835, 38);
  buffer.writeInt32LE(2835, 42);

  for (let y = 0; y < height; y += 1) {
    const rowOffset = 54 + y * rowSize;

    for (let x = 0; x < width; x += 1) {
      const pixelOffset = rowOffset + x * 3;
      buffer[pixelOffset] = blue;
      buffer[pixelOffset + 1] = green;
      buffer[pixelOffset + 2] = red;
    }
  }

  return buffer;
}

function encodeGifLzw(indices: readonly number[]): Buffer {
  const minCodeSize = 2;
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const codeSize = minCodeSize + 1;
  const output: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;

  function writeCode(code: number) {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;

    while (bitCount >= 8) {
      output.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  }

  for (const index of indices) {
    writeCode(clearCode);
    writeCode(index);
  }

  writeCode(endCode);

  if (bitCount > 0) {
    output.push(bitBuffer & 0xff);
  }

  return Buffer.from(output);
}

function createAnimatedGif(
  width: number,
  height: number,
  frameIndices: readonly (readonly number[])[],
): Buffer {
  const parts: Buffer[] = [Buffer.from('GIF89a', 'ascii')];
  const descriptor = Buffer.alloc(7);
  descriptor.writeUInt16LE(width, 0);
  descriptor.writeUInt16LE(height, 2);
  descriptor[4] = 0x81;
  parts.push(descriptor);

  const palette = Buffer.from([
    220, 30, 30, 30, 60, 220, 30, 180, 90, 240, 240, 240,
  ]);
  parts.push(palette);

  for (const frame of frameIndices) {
    // One graphic control extension (100 ms delay) per frame.
    parts.push(Buffer.from([0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00]));
    const imageDescriptor = Buffer.alloc(10);
    imageDescriptor[0] = 0x2c;
    imageDescriptor.writeUInt16LE(width, 5);
    imageDescriptor.writeUInt16LE(height, 7);
    parts.push(imageDescriptor);

    const lzw = encodeGifLzw(frame);
    const blocks: Buffer[] = [Buffer.from([2])];

    for (let offset = 0; offset < lzw.length; offset += 255) {
      const chunk = lzw.subarray(offset, offset + 255);
      blocks.push(Buffer.from([chunk.length]), chunk);
    }

    blocks.push(Buffer.from([0]));
    parts.push(...blocks);
  }

  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

async function sampleThumbnail(
  page: Page,
  alt: string,
  xFraction: number,
  yFraction: number,
): Promise<number[]> {
  return page.evaluate(
    async ({ alt, xFraction, yFraction }) => {
      const image = Array.from(document.querySelectorAll('img')).find(
        (candidate) => candidate.alt === alt,
      );

      if (!image) {
        throw new Error(`Missing thumbnail for ${alt}.`);
      }

      if (!image.complete) {
        await new Promise<void>((resolve, reject) => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => reject(new Error('Load')), {
            once: true,
          });
        });
      }

      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');

      if (!context || canvas.width === 0 || canvas.height === 0) {
        throw new Error('Thumbnail canvas unavailable.');
      }

      context.drawImage(image, 0, 0);
      const x = Math.min(
        canvas.width - 1,
        Math.max(0, Math.floor(xFraction * canvas.width)),
      );
      const y = Math.min(
        canvas.height - 1,
        Math.max(0, Math.floor(yFraction * canvas.height)),
      );
      const data = context.getImageData(x, y, 1, 1).data;
      return [data[0]!, data[1]!, data[2]!, data[3]!];
    },
    { alt, xFraction, yFraction },
  );
}

test('imports WebP, BMP, AVIF, animated GIF and oriented transparent images', async ({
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

  const webp = await createCanvasImage(
    page,
    'image/webp',
    60,
    40,
    'solid-blue',
  );
  const transparentPng = await createCanvasImage(
    page,
    'image/png',
    40,
    20,
    'half-red-transparent',
  );
  const orientedJpeg = addExifOrientation6(
    await createCanvasImage(page, 'image/jpeg', 4, 2, 'half-red-blue'),
  );
  const bmp = createBmp(16, 8, [30, 160, 60]);
  const gif = createAnimatedGif(4, 2, [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [1, 1, 1, 1, 1, 1, 1, 1],
  ]);
  const avif = Buffer.from(AVIF_BASE64, 'base64');

  await page.locator('input[type="file"][multiple]').setInputFiles([
    { name: 'paisaje.webp', mimeType: 'image/webp', buffer: webp },
    { name: 'mapa.bmp', mimeType: 'image/bmp', buffer: bmp },
    { name: 'animada.gif', mimeType: 'image/gif', buffer: gif },
    { name: 'foto.avif', mimeType: 'image/avif', buffer: avif },
    { name: 'orientada.jpg', mimeType: 'image/jpeg', buffer: orientedJpeg },
    {
      name: 'transparente.png',
      mimeType: 'image/png',
      buffer: transparentPng,
    },
  ]);

  await expect(
    page.getByText('Añadiste 6 personajes. Ya tienes 6 de 24.'),
  ).toBeVisible({ timeout: 30_000 });
  const detailSummaries = page.getByText('Detalles');
  const detailCount = await detailSummaries.count();

  for (let index = 0; index < detailCount; index += 1) {
    await detailSummaries.nth(index).click();
  }

  await expect(page.getByText('60 × 40 px · WebP')).toBeVisible();
  await expect(page.getByText('16 × 8 px · BMP')).toBeVisible();
  await expect(page.getByText('4 × 2 px · GIF')).toBeVisible();
  await expect(page.getByText('4 × 2 px · AVIF')).toBeVisible();
  await expect(page.getByText('2 × 4 px · JPEG')).toBeVisible();
  await expect(page.getByText('40 × 20 px · PNG')).toBeVisible();

  const orientedTop = await sampleThumbnail(
    page,
    'Miniatura de orientada',
    0.5,
    0.25,
  );
  const orientedBottom = await sampleThumbnail(
    page,
    'Miniatura de orientada',
    0.5,
    0.75,
  );
  expect(orientedTop[0]).toBeGreaterThan(150);
  expect(orientedTop[1]).toBeLessThan(130);
  expect(orientedTop[2]).toBeLessThan(130);
  expect(orientedBottom[2]).toBeGreaterThan(150);
  expect(orientedBottom[0]).toBeLessThan(130);
  expect(orientedBottom[1]).toBeLessThan(150);

  const gifCenter = await sampleThumbnail(
    page,
    'Miniatura de animada',
    0.5,
    0.5,
  );
  expect(gifCenter[0]).toBeGreaterThan(150);
  expect(gifCenter[2]).toBeLessThan(130);

  const bmpCenter = await sampleThumbnail(page, 'Miniatura de mapa', 0.5, 0.5);
  expect(bmpCenter[1]).toBeGreaterThan(120);
  expect(bmpCenter[0]).toBeLessThan(120);

  const webpCenter = await sampleThumbnail(
    page,
    'Miniatura de paisaje',
    0.5,
    0.5,
  );
  expect(webpCenter[2]).toBeGreaterThan(150);

  const transparentWhite = await sampleThumbnail(
    page,
    'Miniatura de transparente',
    0.75,
    0.5,
  );
  expect(transparentWhite.slice(0, 3).every((channel) => channel > 235)).toBe(
    true,
  );

  const avifLeft = await sampleThumbnail(page, 'Miniatura de foto', 0.25, 0.5);
  const avifRight = await sampleThumbnail(page, 'Miniatura de foto', 0.75, 0.5);
  expect(avifLeft[0]).toBeGreaterThan(150);
  expect(avifRight.slice(0, 3).every((channel) => channel > 235)).toBe(true);
  expect(errors).toEqual([]);
});

test('pastes image bytes and rejects text, HTML and URL pastes without requests', async ({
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
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  const origin = new URL(page.url()).origin;
  const png = await createCanvasImage(page, 'image/png', 30, 20, 'solid-blue');

  const pasteResult = await page.evaluate(
    async ({ bytes }) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(bytes)], 'pegada.png', {
          type: 'image/png',
        }),
      );
      transfer.setData(
        'text/html',
        '<img src="https://example.invalid/remote.png">',
      );
      const event = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { bytes: Array.from(png) },
  );

  expect(pasteResult).toBe(true);
  await expect(
    page.getByRole('heading', { level: 4, name: 'pegada' }),
  ).toBeVisible();
  await page.getByText('Detalles').click();
  await expect(page.getByText('30 × 20 px · PNG')).toBeVisible();

  const rejected = await page.evaluate(() => {
    const results: boolean[] = [];

    for (const data of [
      { 'text/plain': 'solo texto' },
      { 'text/html': '<img src="https://example.invalid/html.png">' },
      { 'text/uri-list': 'https://example.invalid/url.png' },
      {
        'text/uri-list': 'https://example.invalid/url2.png',
        'text/html': '<a href="https://example.invalid/url2.png">x</a>',
      },
    ]) {
      const transfer = new DataTransfer();

      for (const [type, value] of Object.entries(data)) {
        transfer.setData(type, value);
      }

      const event = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      });
      document.body.dispatchEvent(event);
      results.push(event.defaultPrevented);
    }

    return results;
  });

  expect(rejected).toEqual([false, true, true, true]);
  await expect(page.getByRole('alert')).toHaveText(
    'Copiaste un enlace. Haz clic derecho sobre la imagen y elige «Copiar imagen».',
  );
  await expect(
    page
      .getByRole('list', { name: 'Personajes de la lámina' })
      .getByRole('article'),
  ).toHaveCount(1);

  const corruptPastePrevented = await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(
        [
          new Uint8Array([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
          ]),
        ],
        'rota.png',
        { type: 'image/png' },
      ),
    );
    const event = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer,
    });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });

  expect(corruptPastePrevented).toBe(true);
  await expect(page.getByText('No pudimos abrir 1 imagen.')).toBeVisible();
  await expect(page.getByText('rota.png', { exact: true })).toBeVisible();
  await expect(page.getByText(/No se pudo leer la imagen/)).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Personajes de la lámina' })
      .getByRole('article'),
  ).toHaveCount(1);

  const editablePastePrevented = await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'text';
    document.body.append(input);
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array([1, 2, 3])], 'no.png', { type: 'image/png' }),
    );
    const event = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer,
    });
    input.dispatchEvent(event);
    const prevented = event.defaultPrevented;
    input.remove();
    return prevented;
  });

  expect(editablePastePrevented).toBe(false);
  await expect(
    page
      .getByRole('list', { name: 'Personajes de la lámina' })
      .getByRole('article'),
  ).toHaveCount(1);

  for (const url of requests) {
    expect(url).not.toContain('example.invalid');
    if (url.startsWith('http://') || url.startsWith('https://')) {
      expect(new URL(url).origin).toBe(origin);
    }
  }
  expect(errors).toEqual([]);
});

function selectionProgress(page: Page) {
  return page.getByRole('progressbar', {
    name: 'Personajes seleccionados',
  });
}

test('pastes from the clipboard button only when the clipboard contains an image', async ({
  page,
  context,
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

  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://127.0.0.1:4173',
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
  const pasteButton = page.getByRole('button', {
    name: 'Pegar imagen',
  });

  await page.evaluate(async () => {
    await navigator.clipboard.writeText('solo texto');
    window.dispatchEvent(new Event('focus'));
  });
  await expect(pasteButton).toBeDisabled();
  await expect(
    page.getByText(/No hay una imagen en el portapapeles/),
  ).toBeVisible();

  const png = await createCanvasImage(page, 'image/png', 30, 20, 'solid-blue');
  await page.evaluate(
    async ({ bytes }) => {
      const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
      window.dispatchEvent(new Event('focus'));
    },
    { bytes: Array.from(png) },
  );
  await expect(pasteButton).toBeEnabled();
  await expect(
    page.getByText('Hay una imagen en el portapapeles lista para pegar.'),
  ).toBeVisible();

  await pasteButton.click();
  await expect(
    page.getByRole('heading', { level: 4, name: 'Personaje 1' }),
  ).toBeVisible();
  await page.getByText('Detalles').click();
  await expect(page.getByText('30 × 20 px · PNG')).toBeVisible();
  await expect(
    page.getByText('Añadiste un personaje. Ya tienes 1 de 24.'),
  ).toBeVisible();
  await expect(selectionProgress(page)).toHaveAttribute('aria-valuenow', '1');

  await page.evaluate(async () => {
    await navigator.clipboard.writeText('otra vez texto');
    window.dispatchEvent(new Event('focus'));
  });
  await expect(pasteButton).toBeDisabled();
  await expect(
    page.getByText(/No hay una imagen en el portapapeles/),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('reports unsupported signatures and corrupt new formats individually', async ({
  page,
}) => {
  await page.goto('/');

  const corruptGif = Buffer.concat([
    Buffer.from('GIF89a', 'ascii'),
    Buffer.from('esto no es un gif'),
  ]);
  const disguisedHeic = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
    0x00, 0x00, 0x00, 0x00, 0x6d, 0x69, 0x66, 0x31, 0x68, 0x65, 0x69, 0x63,
  ]);

  await page.locator('input[type="file"][multiple]').setInputFiles([
    { name: 'rota.gif', mimeType: 'image/gif', buffer: corruptGif },
    {
      name: 'disfrazada.avif',
      mimeType: 'image/avif',
      buffer: disguisedHeic,
    },
    {
      name: 'vector.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    },
    { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') },
  ]);

  await expect(page.getByText('No pudimos abrir 4 imágenes.')).toBeVisible();
  await expect(page.getByText('rota.gif', { exact: true })).toBeVisible();
  await expect(page.getByText(/No se pudo leer la imagen/)).toBeVisible();
  await expect(
    page.getByText('disfrazada.avif', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('vector.svg', { exact: true })).toBeVisible();
  await expect(page.getByText('notas.txt', { exact: true })).toBeVisible();
  expect(await page.getByText(/Formato no compatible/).count()).toBe(3);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Crea tu lámina' }),
  ).toBeVisible();
});
