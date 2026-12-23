import {
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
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
  DEFAULT_COLOR_GRID_LINES,
  DEFAULT_INCLUDE_TITLE_BAR,
  DEFAULT_SHEET_TITLE,
  SHEET_EXPORT_SIDES,
  SheetExportNotReadyError,
  SheetTitleNotReadyError,
  buildSheetDrawing,
  collectSheetExportTasks,
  deriveTitleBarRect,
  evaluateSheetTitle,
  type SheetCreditOperation,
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
  includeTitleBar?: boolean;
  colorGridLines?: boolean;
  title?: string;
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

  const includeTitleBar = options.includeTitleBar ?? DEFAULT_INCLUDE_TITLE_BAR;
  const colorGridLines = options.colorGridLines ?? DEFAULT_COLOR_GRID_LINES;
  const title = options.title ?? DEFAULT_SHEET_TITLE;

  if (includeTitleBar) {
    const titleFit = evaluateSheetTitle(title, deriveTitleBarRect(template));

    if (!titleFit.fits) {
      throw new SheetTitleNotReadyError(titleFit);
    }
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
      includeTitleBar,
      colorGridLines,
      title,
      cropTargets,
      labelTargets,
    });
    const page = document.addPage([
      transform.toPdfLength(A4_LANDSCAPE.width),
      transform.toPdfLength(A4_LANDSCAPE.height),
    ]);

    for (const operation of operations) {
      drawOperation(document, page, font, operation, embeddedImages);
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
  document: PDFDocument,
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
    if (operation.fillColor) {
      page.drawRectangle({
        x: operation.rect.x,
        y: operation.rect.y,
        width: operation.rect.width,
        height: operation.rect.height,
        color: rgb(
          operation.fillColor.r,
          operation.fillColor.g,
          operation.fillColor.b,
        ),
      });
    } else {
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
    }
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

  if (operation.kind === 'title' || operation.kind === 'credit') {
    const width = font.widthOfTextAtSize(operation.text, operation.size);
    const radians = (operation.rotation * Math.PI) / 180;
    const directionX = Math.cos(radians);
    const directionY = Math.sin(radians);
    page.drawText(operation.text, {
      x: operation.center.x - (directionX * width) / 2,
      y: operation.center.y - (directionY * width) / 2,
      size: operation.size,
      font,
      color: rgb(operation.color.r, operation.color.g, operation.color.b),
      rotate: degrees(operation.rotation),
    });

    if (operation.kind === 'credit') {
      addCreditLink(document, page, operation);
    }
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

function addCreditLink(
  document: PDFDocument,
  page: PDFPage,
  operation: SheetCreditOperation,
) {
  const { context } = document;
  const link = context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Link'),
    Rect: [
      operation.linkRect.x,
      operation.linkRect.y,
      operation.linkRect.x + operation.linkRect.width,
      operation.linkRect.y + operation.linkRect.height,
    ],
    Border: [0, 0, 0],
    A: context.obj({
      Type: PDFName.of('Action'),
      S: PDFName.of('URI'),
      URI: PDFString.of(operation.url),
    }),
  });

  page.node.addAnnot(context.register(link));
}
