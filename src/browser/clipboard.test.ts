import { describe, expect, it, vi } from 'vitest';
import {
  getPastedImageFiles,
  isEditablePasteTarget,
  type ClipboardDataLike,
  type ClipboardFileItem,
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
