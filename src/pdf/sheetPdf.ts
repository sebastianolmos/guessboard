import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import {
  renderSheetImageToJpeg,
  type SheetImageRenderer,
} from '../browser/sheetImageRenderer';
import { deriveCropTargets } from '../domain/crop';
import { deriveLabelTargets } from '../domain/nameFit';
import { A4_LANDSCAPE, createPdfTransform } from '../domain/pdfTransform';
import { deriveReadiness } from '../domain/readiness';
import { createSheetScene } from '../domain/scene';
import {
  SHEET_EXPORT_SIDES,
  SheetExportNotReadyError,
  buildSheetDrawing,
  collectSheetExportTasks,
  type SheetDrawingOperation,
  type SheetExportImageTask,
} from '../domain/sheetDrawing';
import type { CharacterRecord, ImageRecord } from '../domain/session';
import { GUESSBOARD_TEMPLATE, type BoardTemplate } from '../domain/template';

export const SHEET_PDF_FILENAME = 'guessboard-lamina.pdf';
export const SHEET_PDF_TITLE = 'GuessBoard sheet';
export const SHEET_EXPORT_RENDER_CONCURRENCY = 3;

export interface CreateSheetPdfOptions {
  slots: readonly (string | null)[];
  characters: Record<string, CharacterRecord>;
  images: Record<string, ImageRecord>;
  includeCutMarks?: boolean;
  template?: BoardTemplate;
  renderImage?: SheetImageRenderer;
  renderConcurrency?: number;
}

export async function createSheetPdf(
  options: CreateSheetPdfOptions,
): Promise<Uint8Array> {
  const template = options.template ?? GUESSBOARD_TEMPLATE;
  const readiness = deriveReadiness(
    options.slots,
    options.characters,
    options.images,
  );

  if (!readiness.ready) {
    throw new SheetExportNotReadyError(readiness);
  }

  const document = await PDFDocument.create();
  document.setTitle(SHEET_PDF_TITLE);
  document.setCreator('GuessBoard');
  document.setProducer('GuessBoard');

  const font = await document.embedFont(StandardFonts.Helvetica);
  const cropTargets = deriveCropTargets(template);
  const labelTargets = deriveLabelTargets(template);
  const transform = createPdfTransform(template.sheet, A4_LANDSCAPE);
  const tasks = collectSheetExportTasks(
    template,
    options.slots,
    options.characters,
    options.images,
  );
  const embeddedImages = await renderAndEmbedImages(document, tasks, options);

  for (const side of SHEET_EXPORT_SIDES) {
    const scene = createSheetScene(template, side, { main: options.slots });
    const operations = buildSheetDrawing(scene, transform, {
      characters: options.characters,
      images: options.images,
      includeCutMarks: options.includeCutMarks,
      cropTargets,
      labelTargets,
    });
    const page = document.addPage([
      transform.toPdfLength(A4_LANDSCAPE.width),
      transform.toPdfLength(A4_LANDSCAPE.height),
    ]);

    for (const operation of operations) {
      drawOperation(page, font, operation, embeddedImages);
    }
  }

  return document.save();
}

async function renderAndEmbedImages(
  document: PDFDocument,
  tasks: readonly SheetExportImageTask[],
  options: CreateSheetPdfOptions,
): Promise<Map<string, PDFImage>> {
  const renderImage = options.renderImage ?? renderSheetImageToJpeg;
  const requestedConcurrency = Math.floor(
    options.renderConcurrency ?? SHEET_EXPORT_RENDER_CONCURRENCY,
  );
  const concurrency =
    Number.isFinite(requestedConcurrency) && requestedConcurrency > 0
      ? requestedConcurrency
      : SHEET_EXPORT_RENDER_CONCURRENCY;
  const workerCount = Math.min(concurrency, tasks.length);
  const embedded = new Map<string, PDFImage>();
  let nextIndex = 0;
  let failure: unknown = null;

  async function worker(): Promise<void> {
    while (failure === null && nextIndex < tasks.length) {
      const task = tasks[nextIndex];
      nextIndex += 1;

      if (!task) {
        return;
      }

      try {
        const character = options.characters[task.characterId];
        const image = character ? options.images[character.imageId] : undefined;

        if (!image) {
          throw new Error(`Missing image for export task ${task.key}.`);
        }

        const rendered = await renderImage(task, image.original);

        if (failure !== null) {
          return;
        }

        let pdfImage: PDFImage;

        if (rendered.mimeType === 'image/jpeg') {
          pdfImage = await document.embedJpg(rendered.bytes);
        } else if (rendered.mimeType === 'image/png') {
          pdfImage = await document.embedPng(rendered.bytes);
        } else {
          throw new Error(`Unsupported export image type for ${task.key}.`);
        }

        embedded.set(task.key, pdfImage);
      } catch (error) {
        failure = error;
        return;
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (failure !== null) {
    throw failure;
  }

  return embedded;
}

function drawOperation(
  page: PDFPage,
  font: PDFFont,
  operation: SheetDrawingOperation,
  embeddedImages: Map<string, PDFImage>,
) {
  if (operation.kind === 'line') {
    page.drawLine({
      start: operation.start,
      end: operation.end,
      thickness: operation.thickness,
      color: rgb(operation.color.r, operation.color.g, operation.color.b),
    });
    return;
  }

  if (operation.kind === 'rectangle') {
    page.drawRectangle({
      x: operation.rect.x,
      y: operation.rect.y,
      width: operation.rect.width,
      height: operation.rect.height,
      borderWidth: operation.borderThickness,
      borderColor: rgb(
        operation.borderColor.r,
        operation.borderColor.g,
        operation.borderColor.b,
      ),
    });
    return;
  }

  if (operation.kind === 'image') {
    const image = embeddedImages.get(operation.key);

    if (!image) {
      throw new Error(`Missing embedded image for ${operation.key}.`);
    }

    page.drawImage(image, {
      x: operation.rect.x,
      y: operation.rect.y,
      width: operation.rect.width,
      height: operation.rect.height,
    });
    return;
  }

  const width = font.widthOfTextAtSize(operation.text, operation.size);
  page.drawText(operation.text, {
    x: operation.center.x - width / 2,
    y: operation.center.y,
    size: operation.size,
    font,
    color: rgb(operation.color.r, operation.color.g, operation.color.b),
  });
}
