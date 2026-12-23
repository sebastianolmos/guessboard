import { describe, expect, it, vi } from 'vitest';
import {
  PASTED_URL_MESSAGE,
  clipboardContainsImage,
  getClipboardReadPermission,
  getPastedImageFiles,
  isClipboardPermissionError,
  isClipboardReadSupported,
  isEditablePasteTarget,
  isPastedUrlOnly,
  readClipboardImageFiles,
  type ClipboardDataLike,
  type ClipboardFileItem,
  type ClipboardReader,
  type ClipboardReaderItem,
  type PermissionsLike,
} from './clipboard';

function makeFile(
  name: string,
  type = 'image/png',
  bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
): File {
  return new File([bytes], name, { type });
}

function fileItem(
  file: File | null,
  type = file?.type ?? '',
): ClipboardFileItem {
  return {
    kind: 'file',
    type,
    getAsFile: () => file,
  };
}

function stringItem(type: string): ClipboardFileItem {
  return {
    kind: 'string',
    type,
    getAsFile: () => {
      throw new Error('String items must not be read as files.');
    },
  };
}

describe('getPastedImageFiles', () => {
  it('extracts image files from clipboard items', () => {
    const png = makeFile('copia.png', 'image/png');
    const gif = makeFile('animada.gif', 'image/gif');
    const clipboardData: ClipboardDataLike = {
      items: [
        stringItem('text/html'),
        fileItem(png),
        fileItem(gif),
        fileItem(makeFile('notas.txt', 'text/plain')),
      ],
    };

    expect(getPastedImageFiles(clipboardData)).toEqual([png, gif]);
  });

  it('falls back to clipboard files when items are unavailable', () => {
    const webp = makeFile('foto.webp', 'image/webp');
    const clipboardData: ClipboardDataLike = {
      items: [stringItem('text/plain')],
      files: [webp, makeFile('pagina.html', 'text/html')],
    };

    expect(getPastedImageFiles(clipboardData)).toEqual([webp]);
  });

  it('rejects text-only, HTML-only and URL-only payloads', () => {
    expect(
      getPastedImageFiles({
        items: [stringItem('text/plain'), stringItem('text/html')],
        files: [],
      }),
    ).toEqual([]);
    expect(
      getPastedImageFiles({
        items: [stringItem('text/uri-list')],
      }),
    ).toEqual([]);
    expect(getPastedImageFiles(null)).toEqual([]);
    expect(getPastedImageFiles({ items: [], files: [] })).toEqual([]);
  });

  it('accepts generic file items and gives unnamed pasted images a default name', () => {
    const unnamed = makeFile('', 'image/png');
    const renamed = getPastedImageFiles({
      items: [fileItem(unnamed, 'image/png')],
    });

    expect(renamed).toHaveLength(1);
    expect(renamed[0]?.name).toBe('Imagen pegada.png');
    expect(renamed[0]?.type).toBe('image/png');

    const unnamedGif = getPastedImageFiles({
      files: [makeFile('', 'image/gif')],
    });
    expect(unnamedGif[0]?.name).toBe('Imagen pegada.gif');

    const generic = makeFile('mapa.bmp', '');
    expect(getPastedImageFiles({ files: [generic] })).toEqual([generic]);
  });

  it('does not read non-file entries or throw on missing files', () => {
    const invalidItem: ClipboardFileItem = {
      kind: 'file',
      type: 'image/png',
      getAsFile: vi.fn(() => null),
    };

    expect(getPastedImageFiles({ items: [invalidItem] })).toEqual([]);
    expect(invalidItem.getAsFile).toHaveBeenCalledTimes(1);
  });
});

describe('isPastedUrlOnly', () => {
  function clipboardWithData(data: Record<string, string>): ClipboardDataLike {
    return {
      items: [],
      files: [],
      getData: (format) => data[format] ?? '',
    };
  }

  it('detects URL-only text, URI lists and HTML image or link references', () => {
    expect(
      isPastedUrlOnly(
        clipboardWithData({ 'text/plain': 'https://example.invalid/a.png' }),
      ),
    ).toBe(true);
    expect(
      isPastedUrlOnly(
        clipboardWithData({ 'text/plain': '  www.example.invalid/a.png  ' }),
      ),
    ).toBe(true);
    expect(
      isPastedUrlOnly(
        clipboardWithData({
          'text/uri-list': '# comment\nhttps://example.invalid/a.png',
        }),
      ),
    ).toBe(true);
    expect(
      isPastedUrlOnly(
        clipboardWithData({
          'text/html': '<img src="https://example.invalid/a.png">',
        }),
      ),
    ).toBe(true);
    expect(
      isPastedUrlOnly(
        clipboardWithData({
          'text/html': '<a href="https://example.invalid/">enlace</a>',
        }),
      ),
    ).toBe(true);
  });

  it('ignores plain text, unrelated HTML, comments and missing clipboard data', () => {
    expect(isPastedUrlOnly(clipboardWithData({ 'text/plain': 'hola' }))).toBe(
      false,
    );
    expect(
      isPastedUrlOnly(clipboardWithData({ 'text/html': '<p>hola</p>' })),
    ).toBe(false);
    expect(
      isPastedUrlOnly(
        clipboardWithData({ 'text/uri-list': '# solo comentario' }),
      ),
    ).toBe(false);
    expect(isPastedUrlOnly({ items: [], files: [] })).toBe(false);
    expect(isPastedUrlOnly(null)).toBe(false);
    expect(PASTED_URL_MESSAGE).toContain('Copiar imagen');
  });
});

function clipboardItem(
  types: string[],
  blobs: Record<string, Blob> = {},
): ClipboardReaderItem {
  return {
    types,
    getType: vi.fn(async (type: string) => {
      const blob = blobs[type];

      if (!blob) {
        throw new Error(`Unexpected getType(${type}).`);
      }

      return blob;
    }),
  };
}

describe('clipboard read support and permissions', () => {
  it('detects support from the reader shape', () => {
    const reader: ClipboardReader = { read: async () => [] };

    expect(isClipboardReadSupported(reader)).toBe(true);
    expect(isClipboardReadSupported({} as ClipboardReader)).toBe(false);
  });

  it('reports clipboard-read permission states and falls back safely', async () => {
    const permissions = (stateOrError: string | Error): PermissionsLike => ({
      query: vi.fn(async () => {
        if (stateOrError instanceof Error) {
          throw stateOrError;
        }

        return { state: stateOrError };
      }),
    });

    await expect(
      getClipboardReadPermission(permissions('granted')),
    ).resolves.toBe('granted');
    await expect(
      getClipboardReadPermission(permissions('prompt')),
    ).resolves.toBe('prompt');
    await expect(
      getClipboardReadPermission(permissions('denied')),
    ).resolves.toBe('denied');
    await expect(
      getClipboardReadPermission(permissions('unknown')),
    ).resolves.toBe('unavailable');
    await expect(
      getClipboardReadPermission(permissions(new Error('Unsupported.'))),
    ).resolves.toBe('unavailable');
    await expect(
      getClipboardReadPermission({} as PermissionsLike),
    ).resolves.toBe('unavailable');
  });
});

describe('clipboard image detection and reading', () => {
  it('prefers supported raster image types and ignores text or HTML', async () => {
    const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const item = clipboardItem(['text/html', 'image/webp', 'image/png'], {
      'image/webp': new Blob([new Uint8Array([9])], { type: 'image/webp' }),
      'image/png': png,
    });
    const reader: ClipboardReader = { read: vi.fn(async () => [item]) };

    await expect(clipboardContainsImage(reader)).resolves.toBe(true);

    const files = await readClipboardImageFiles(reader);

    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe('Imagen pegada.png');
    expect(files[0]?.type).toBe('image/png');
    expect(await files[0]?.text()).toBe('\u0001\u0002\u0003');
    expect(item.getType).toHaveBeenCalledWith('image/png');
  });

  it('returns no files for text-only or HTML-only clipboard contents', async () => {
    const reader: ClipboardReader = {
      read: vi.fn(async () => [
        clipboardItem(['text/plain', 'text/html']),
        clipboardItem(['text/uri-list']),
      ]),
    };

    await expect(clipboardContainsImage(reader)).resolves.toBe(false);
    await expect(readClipboardImageFiles(reader)).resolves.toEqual([]);
  });

  it('names multiple clipboard images distinctly and keeps the blob type', async () => {
    const gif = new Blob([new Uint8Array([4, 5])], { type: 'image/gif' });
    const svg = new Blob(['<svg></svg>'], { type: '' });
    const reader: ClipboardReader = {
      read: vi.fn(async () => [
        clipboardItem(['image/gif'], { 'image/gif': gif }),
        clipboardItem(['image/svg+xml'], { 'image/svg+xml': svg }),
      ]),
    };

    const files = await readClipboardImageFiles(reader);

    expect(files.map((file) => [file.name, file.type])).toEqual([
      ['Imagen pegada 1.gif', 'image/gif'],
      ['Imagen pegada 2.svg', 'image/svg+xml'],
    ]);
  });

  it('throws when clipboard reading is unavailable and propagates read errors', async () => {
    await expect(
      readClipboardImageFiles({} as ClipboardReader),
    ).rejects.toThrow('Clipboard read is not available.');
    await expect(
      clipboardContainsImage({
        read: vi.fn(async () => {
          throw new DOMException('Blocked.', 'NotAllowedError');
        }),
      }),
    ).rejects.toThrow('Blocked.');
  });

  it('recognizes permission errors structurally', () => {
    expect(
      isClipboardPermissionError(new DOMException('x', 'NotAllowedError')),
    ).toBe(true);
    expect(isClipboardPermissionError({ name: 'SecurityError' })).toBe(true);
    expect(isClipboardPermissionError(new Error('Other'))).toBe(false);
    expect(isClipboardPermissionError(null)).toBe(false);
    expect(isClipboardPermissionError('NotAllowedError')).toBe(false);
  });
});

describe('isEditablePasteTarget', () => {
  it('recognizes text inputs, textareas and contenteditable regions', () => {
    const input = document.createElement('input');
    input.type = 'text';
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    editable.append(child);

    expect(isEditablePasteTarget(input)).toBe(true);
    expect(isEditablePasteTarget(textarea)).toBe(true);
    expect(isEditablePasteTarget(editable)).toBe(true);
    expect(isEditablePasteTarget(child)).toBe(true);
  });

  it('ignores non-text inputs, buttons and non-elements', () => {
    expect(isEditablePasteTarget(null)).toBe(false);
    expect(isEditablePasteTarget(window)).toBe(false);
    expect(isEditablePasteTarget(document.createElement('button'))).toBe(false);
    expect(isEditablePasteTarget(document.createElement('div'))).toBe(false);

    for (const type of ['file', 'checkbox', 'button']) {
      const input = document.createElement('input');
      input.type = type;
      expect(isEditablePasteTarget(input)).toBe(false);
    }
  });
});
