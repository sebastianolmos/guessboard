export interface ClipboardFileItem {
  kind: string;
  type: string;
  getAsFile: () => File | null;
}

export interface ClipboardDataLike {
  items?: ArrayLike<ClipboardFileItem> | null;
  files?: ArrayLike<File> | null;
}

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

function normalizePastedFile(file: File): File {
  if (file.name.trim() !== '') {
    return file;
  }

  const type = file.type.toLowerCase();
  const extension = PASTED_EXTENSIONS[type] ?? 'png';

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
