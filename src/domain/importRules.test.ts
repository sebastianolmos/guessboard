import { describe, expect, it } from 'vitest';
import { IMAGE_FORMAT_LABELS, detectImageFormat } from './imageFormat';
import {
  IMPORT_EMPTY_MESSAGE,
  IMPORT_UNSUPPORTED_MESSAGE,
  getCharacterName,
  isGenericCharacterName,
  resolveImportCharacterName,
  validateImportCandidate,
} from './importRules';
import { evaluateNameFit } from './nameFit';

function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function ftypBytes(majorBrand: string, compatibleBrands: string[]): Uint8Array {
  const size = 16 + compatibleBrands.length * 4;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, size, false);
  bytes.set(asciiBytes('ftyp'), 4);
  bytes.set(asciiBytes(majorBrand), 8);
  view.setUint32(12, 0, false);

  compatibleBrands.forEach((brand, index) => {
    bytes.set(asciiBytes(brand), 16 + index * 4);
  });

  return bytes;
}

describe('detectImageFormat', () => {
  it('detects JPEG, PNG, GIF, WebP, AVIF and BMP signatures', () => {
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'jpeg',
    );
    expect(
      detectImageFormat(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe('png');
    expect(detectImageFormat(asciiBytes('GIF89a'))).toBe('gif');
    expect(detectImageFormat(asciiBytes('GIF87a'))).toBe('gif');
    expect(
      detectImageFormat(asciiBytes('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')),
    ).toBe('webp');
    expect(detectImageFormat(ftypBytes('avif', ['mif1', 'miaf']))).toBe('avif');
    expect(detectImageFormat(ftypBytes('avis', []))).toBe('avif');
    expect(detectImageFormat(ftypBytes('mif1', ['miaf', 'avif']))).toBe('avif');
    expect(detectImageFormat(asciiBytes('BM\u0000\u0000'))).toBe('bmp');
  });

  it('rejects HEIC, TIFF, SVG, text and truncated data', () => {
    expect(detectImageFormat(new Uint8Array([0xff]))).toBeNull();
    expect(detectImageFormat(asciiBytes('GIF89'))).toBeNull();
    expect(
      detectImageFormat(asciiBytes('RIFF\u0000\u0000\u0000\u0000WEB')),
    ).toBe(null);
    expect(detectImageFormat(ftypBytes('heic', ['mif1', 'heic']))).toBeNull();
    expect(detectImageFormat(ftypBytes('mif1', ['heic']))).toBeNull();
    expect(detectImageFormat(asciiBytes('II*\u0000'))).toBeNull();
    expect(detectImageFormat(asciiBytes('<svg></svg>'))).toBeNull();
    expect(detectImageFormat(asciiBytes('esto es texto'))).toBeNull();
    expect(detectImageFormat(new Uint8Array())).toBeNull();
  });

  it('exposes display labels for every format', () => {
    expect(IMAGE_FORMAT_LABELS).toEqual({
      jpeg: 'JPEG',
      png: 'PNG',
      webp: 'WebP',
      avif: 'AVIF',
      gif: 'GIF',
      bmp: 'BMP',
    });
  });
});

describe('validateImportCandidate', () => {
  it('accepts the supported raster MIME types and extensions', () => {
    for (const [name, type] of [
      ['foto.jpg', 'image/jpeg'],
      ['dibujo.png', 'image/png'],
      ['foto.webp', 'image/webp'],
      ['foto.avif', 'image/avif'],
      ['animacion.gif', 'image/gif'],
      ['mapa.bmp', 'image/bmp'],
      ['mapa2.bmp', 'image/x-ms-bmp'],
    ] as const) {
      expect(validateImportCandidate({ name, type, size: 10 })).toBeNull();
    }
  });

  it('accepts allowed extensions when the browser has no MIME type', () => {
    for (const name of [
      'FOTO.JPEG',
      'foto.png',
      'foto.webp',
      'foto.avif',
      'foto.gif',
      'foto.bmp',
    ]) {
      expect(validateImportCandidate({ name, type: '', size: 10 })).toBeNull();
      expect(
        validateImportCandidate({
          name,
          type: 'application/octet-stream',
          size: 10,
        }),
      ).toBeNull();
    }
  });

  it('rejects empty and unsupported files with Spanish messages', () => {
    expect(
      validateImportCandidate({
        name: 'vacia.png',
        type: 'image/png',
        size: 0,
      }),
    ).toBe(IMPORT_EMPTY_MESSAGE);

    for (const [name, type] of [
      ['foto.heic', 'image/heic'],
      ['foto.heif', 'image/heif'],
      ['foto.tif', 'image/tiff'],
      ['vector.svg', 'image/svg+xml'],
      ['notas.txt', 'text/plain'],
      ['pagina.html', 'text/html'],
      ['enlace.url', 'text/uri-list'],
      ['falsa.png', 'image/tiff'],
    ] as const) {
      expect(validateImportCandidate({ name, type, size: 10 })).toBe(
        IMPORT_UNSUPPORTED_MESSAGE,
      );
    }
  });
});

describe('getCharacterName', () => {
  it('uses the file name without its extension', () => {
    expect(getCharacterName('María José.PNG')).toBe('María José');
    expect(getCharacterName('sin-extension')).toBe('sin-extension');
    expect(getCharacterName('  .png')).toBe('Sin nombre');
    expect(getCharacterName('')).toBe('Sin nombre');
  });
});

describe('character name suggestions', () => {
  it('detects generic sources and names that fail print validation', () => {
    for (const source of [
      '',
      '   ',
      '.png',
      'Sin nombre',
      'image.png',
      'image (2).jpg',
      'Imagen pegada.png',
      'Imagen pegada 3.webp',
      '123456.jpg',
      'IMG_1234.JPG',
      'DSC0001.jpg',
      'DSC_0002.jpg',
      'PXL_20240101_123456789.png',
      'DCIM_99.png',
      'Alejandra Maximiliana de la Fuente.png',
      'Ana 😀.png',
    ]) {
      const baseName = getCharacterName(source);
      expect(isGenericCharacterName(baseName), source).toBe(true);
    }
  });

  it('retains meaningful descriptive names', () => {
    for (const [source, expected] of [
      ['Luna.png', 'Luna'],
      ['María José.PNG', 'María José'],
      ['personaje-01.jpg', 'personaje-01'],
      ['sin-extension', 'sin-extension'],
      ['foto 2.jpg', 'foto 2'],
    ] as const) {
      const baseName = getCharacterName(source);
      expect(isGenericCharacterName(baseName), source).toBe(false);
      expect(resolveImportCharacterName(source, [])).toBe(expected);
    }
  });

  it('allocates distinct Personaje N fallbacks across existing characters', () => {
    const existing = ['Personaje 1', 'personaje 3', 'Luna'];
    expect(resolveImportCharacterName('image.png', existing)).toBe(
      'Personaje 2',
    );
    expect(resolveImportCharacterName('Imagen pegada.png', existing)).toBe(
      'Personaje 2',
    );
    expect(
      resolveImportCharacterName('image.png', [...existing, 'Personaje 2']),
    ).toBe('Personaje 4');
    expect(resolveImportCharacterName('Luna.png', existing)).toBe('Luna');
  });

  it('keeps generated fallback names printable in both labels', () => {
    for (let number = 1; number <= 24; number += 1) {
      const name = `Personaje ${number}`;
      const fit = evaluateNameFit(name);
      expect(fit.ready, name).toBe(true);
    }
  });
});
