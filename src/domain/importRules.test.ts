import { describe, expect, it } from 'vitest';
import { detectImageFormat } from './imageFormat';
import {
  IMPORT_EMPTY_MESSAGE,
  IMPORT_UNSUPPORTED_MESSAGE,
  getCharacterName,
  validateImportCandidate,
} from './importRules';

describe('detectImageFormat', () => {
  it('detects JPEG and PNG signatures', () => {
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'jpeg',
    );
    expect(
      detectImageFormat(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe('png');
  });

  it('rejects other or truncated data', () => {
    expect(detectImageFormat(new Uint8Array([0xff]))).toBeNull();
    expect(
      detectImageFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38])),
    ).toBeNull();
    expect(detectImageFormat(new Uint8Array())).toBeNull();
  });
});

describe('validateImportCandidate', () => {
  it('accepts JPEG and PNG files', () => {
    expect(
      validateImportCandidate({
        name: 'foto.jpg',
        type: 'image/jpeg',
        size: 10,
      }),
    ).toBeNull();
    expect(
      validateImportCandidate({
        name: 'dibujo.png',
        type: 'image/png',
        size: 10,
      }),
    ).toBeNull();
  });

  it('accepts allowed extensions when the browser has no MIME type', () => {
    expect(
      validateImportCandidate({
        name: 'FOTO.JPEG',
        type: '',
        size: 10,
      }),
    ).toBeNull();
    expect(
      validateImportCandidate({
        name: 'foto.png',
        type: 'application/octet-stream',
        size: 10,
      }),
    ).toBeNull();
  });

  it('rejects empty and unsupported files with Spanish messages', () => {
    expect(
      validateImportCandidate({
        name: 'vacia.png',
        type: 'image/png',
        size: 0,
      }),
    ).toBe(IMPORT_EMPTY_MESSAGE);
    expect(
      validateImportCandidate({
        name: 'animacion.gif',
        type: 'image/gif',
        size: 10,
      }),
    ).toBe(IMPORT_UNSUPPORTED_MESSAGE);
    expect(
      validateImportCandidate({
        name: 'notas.txt',
        type: 'text/plain',
        size: 10,
      }),
    ).toBe(IMPORT_UNSUPPORTED_MESSAGE);
    expect(
      validateImportCandidate({
        name: 'falsa.png',
        type: 'image/webp',
        size: 10,
      }),
    ).toBe(IMPORT_UNSUPPORTED_MESSAGE);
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
