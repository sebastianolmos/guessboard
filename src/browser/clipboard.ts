export interface ClipboardFileItem {
  kind: string;
  type: string;
  getAsFile: () => File | null;
}

export interface ClipboardDataLike {
  items?: ArrayLike<ClipboardFileItem> | null;
  files?: ArrayLike<File> | null;
  getData?: (format: string) => string;
}

export const PASTED_URL_MESSAGE =
  'Copiaste un enlace. Haz clic derecho sobre la imagen y elige «Copiar imagen».';

const PASTED_URL_PATTERN = /^(?:https?:\/\/|www\.)\S+$/i;
const HTML_URL_REFERENCE_PATTERN =
  /<(?:a|img)\b[^>]*\b(?:href|src)\s*=\s*(?:"|')?(?:https?:\/\/|www\.)/i;

export interface ClipboardReaderItem {
  types: readonly string[];
  getType: (type: string) => Promise<Blob>;
}

export interface ClipboardReader {
  read: () => Promise<readonly ClipboardReaderItem[]>;
}

export interface PermissionsLike {
  query: (descriptor: { name: string }) => Promise<{ state: string }>;
}

export type ClipboardReadPermission =
  'granted' | 'prompt' | 'denied' | 'unavailable';

const CLIPBOARD_IMAGE_PRIORITY = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
];

const PASTED_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/svg+xml': 'svg',
};

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isCandidateClipboardType(type: string): boolean {
  return (
    type.startsWith('image/') ||
    type === '' ||
    type === 'application/octet-stream'
  );
}

function extensionForPastedType(type: string): string {
  return (
    PASTED_EXTENSIONS[type] ??
    (type
      .split('/')[1]
      ?.replace(/[^a-z0-9]/g, '')
      .slice(0, 10) ||
      'png')
  );
}

function normalizePastedFile(file: File): File {
  if (file.name.trim() !== '') {
    return file;
  }

  const type = file.type.toLowerCase();
  const extension = extensionForPastedType(type);

  return new File([file], `Imagen pegada.${extension}`, {
    type: file.type,
    lastModified: file.lastModified,
  });
}

function isCandidateFile(file: File): boolean {
  return isCandidateClipboardType(file.type.toLowerCase());
}

export function getPastedImageFiles(
  clipboardData: ClipboardDataLike | null | undefined,
): File[] {
  if (!clipboardData) {
    return [];
  }

  const candidates: File[] = [];
  const items = clipboardData.items;

  if (items) {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];

      if (!item || item.kind !== 'file') {
        continue;
      }

      if (!isCandidateClipboardType(item.type.toLowerCase())) {
        continue;
      }

      const file = item.getAsFile();

      if (file && isCandidateFile(file)) {
        candidates.push(normalizePastedFile(file));
      }
    }
  }

  if (candidates.length > 0) {
    return candidates;
  }

  const files = clipboardData.files;

  if (files) {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];

      if (file && isCandidateFile(file)) {
        candidates.push(normalizePastedFile(file));
      }
    }
  }

  return candidates;
}

function getNavigatorClipboard(): ClipboardReader | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }

  try {
    return navigator.clipboard as unknown as ClipboardReader | undefined;
  } catch {
    return undefined;
  }
}

export function isClipboardReadSupported(clipboard?: ClipboardReader): boolean {
  const source = clipboard ?? getNavigatorClipboard();
  return typeof source?.read === 'function';
}

export async function getClipboardReadPermission(
  permissions?: PermissionsLike,
): Promise<ClipboardReadPermission> {
  let source = permissions;

  if (!source && typeof navigator !== 'undefined') {
    try {
      source = navigator.permissions as unknown as PermissionsLike | undefined;
    } catch {
      source = undefined;
    }
  }

  if (!source || typeof source.query !== 'function') {
    return 'unavailable';
  }

  try {
    const status = await source.query({ name: 'clipboard-read' });

    if (
      status.state === 'granted' ||
      status.state === 'prompt' ||
      status.state === 'denied'
    ) {
      return status.state;
    }

    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

function requireClipboardReader(clipboard?: ClipboardReader): ClipboardReader {
  const source = clipboard ?? getNavigatorClipboard();

  if (!source || typeof source.read !== 'function') {
    throw new Error('Clipboard read is not available.');
  }

  return source;
}

function pickClipboardImageType(types: readonly string[]): string | null {
  const lowerTypes = types.map((type) => type.toLowerCase());

  for (const priority of CLIPBOARD_IMAGE_PRIORITY) {
    const index = lowerTypes.indexOf(priority);

    if (index >= 0) {
      return types[index] ?? null;
    }
  }

  return types.find((type) => type.toLowerCase().startsWith('image/')) ?? null;
}

export async function clipboardContainsImage(
  clipboard?: ClipboardReader,
): Promise<boolean> {
  const source = requireClipboardReader(clipboard);
  const items = await source.read();
  return items.some((item) => pickClipboardImageType(item.types) !== null);
}

function createPastedClipboardFile(
  blob: Blob,
  type: string,
  index: number,
  total: number,
): File {
  const normalizedType = type.toLowerCase();
  const extension = extensionForPastedType(normalizedType);
  const baseName = total === 1 ? 'Imagen pegada' : `Imagen pegada ${index + 1}`;

  return new File([blob], `${baseName}.${extension}`, {
    type: blob.type || type,
  });
}

export async function readClipboardImageFiles(
  clipboard?: ClipboardReader,
): Promise<File[]> {
  const source = requireClipboardReader(clipboard);
  const items = await source.read();
  const images: Array<{ blob: Blob; type: string }> = [];

  for (const item of items) {
    const type = pickClipboardImageType(item.types);

    if (!type) {
      continue;
    }

    const blob = await item.getType(type);
    images.push({ blob, type });
  }

  return images.map((image, index) =>
    createPastedClipboardFile(image.blob, image.type, index, images.length),
  );
}

export function isClipboardPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('name' in error)) {
    return false;
  }

  const name = (error as { name?: unknown }).name;
  return name === 'NotAllowedError' || name === 'SecurityError';
}

function readClipboardDataText(
  clipboardData: ClipboardDataLike,
  format: string,
): string {
  if (typeof clipboardData.getData !== 'function') {
    return '';
  }

  try {
    return clipboardData.getData(format) ?? '';
  } catch {
    return '';
  }
}

export function isPastedUrlOnly(
  clipboardData: ClipboardDataLike | null | undefined,
): boolean {
  if (!clipboardData || typeof clipboardData.getData !== 'function') {
    return false;
  }

  const uriList = readClipboardDataText(clipboardData, 'text/uri-list');

  if (
    uriList
      .split(/\r?\n/)
      .map((line) => line.trim())
      .some(
        (line) =>
          line.length > 0 &&
          !line.startsWith('#') &&
          PASTED_URL_PATTERN.test(line),
      )
  ) {
    return true;
  }

  const plainText = readClipboardDataText(clipboardData, 'text/plain').trim();

  if (PASTED_URL_PATTERN.test(plainText)) {
    return true;
  }

  const html = readClipboardDataText(clipboardData, 'text/html').trim();
  return html.length > 0 && HTML_URL_REFERENCE_PATTERN.test(html);
}

export function isEditablePasteTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }

  const element = target as Partial<HTMLElement>;

  if (typeof element.tagName !== 'string') {
    return false;
  }

  if (element.isContentEditable) {
    return true;
  }

  const editableAncestor = element.closest?.('[contenteditable]');

  if (
    editableAncestor &&
    editableAncestor.getAttribute('contenteditable') !== 'false'
  ) {
    return true;
  }

  const tagName = element.tagName.toLowerCase();

  if (tagName === 'textarea') {
    return true;
  }

  if (tagName === 'input') {
    const type = (element as HTMLInputElement).type.toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }

  return false;
}
