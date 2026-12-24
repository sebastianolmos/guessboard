import * as fontkitModule from '@pdf-lib/fontkit';
import {
  LineCapStyle,
  LineJoinStyle,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  clip,
  degrees,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setLineJoin,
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
import {
  A4_LANDSCAPE,
  createPdfTransform,
  type PdfTransform,
} from '../domain/pdfTransform';
import type { PrintFontId } from '../domain/printFonts';
import type { Rect } from '../domain/primitives';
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
import {
  DEFAULT_SHEET_THEME,
  buildThemedSheetPlan,
  resolveSheetTheme,
  themePathToSvgPath,
  type SheetThemeSelection,
  type ThemedSheetOperation,
  type ThemedSheetPlan,
  type ThemedSheetThemeDefinition,
} from '../domain/sheetTheme';
import type { CharacterRecord, ImageRecord } from '../domain/session';
import { GUESSBOARD_TEMPLATE, type BoardTemplate } from '../domain/template';
import {
  ThemeFontUnavailableError,
  getRequiredThemeFontIds,
  loadThemeFontAssets,
  validateThemeFontAssets,
  type ThemeFontAssets,
} from './themeFonts';

// The browser ESM bundle exposes fontkit through its default export while
// Node/CJS interop exposes the same members directly; normalize both.
const fontkit =
  (
    fontkitModule as unknown as {
      default?: typeof fontkitModule;
    }
  ).default ?? fontkitModule;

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
  theme?: SheetThemeSelection;
  themeFonts?: Partial<ThemeFontAssets>;
  loadThemeFonts?: (
    theme: ThemedSheetThemeDefinition,
  ) => Promise<Partial<ThemeFontAssets>>;
  renderImage?: SheetImageRenderer;
  renderConcurrency?: number;
}

export async function createSheetPdf(
  options: CreateSheetPdfOptions,
): Promise<Uint8Array> {
  const template = options.template ?? GUESSBOARD_TEMPLATE;
  const themeSelection = options.theme ?? DEFAULT_SHEET_THEME;
  const theme = resolveSheetTheme(themeSelection);
  const themeFontAssets =
    theme.kind === 'themed'
      ? await resolveThemeFontAssets(theme, options)
      : null;
  const readiness = deriveReadiness(
    options.slots,
    options.characters,
    options.images,
    themeSelection,
  );

  if (!readiness.ready) {
    throw new SheetExportNotReadyError(readiness);
  }

  const includeTitleBar = options.includeTitleBar ?? DEFAULT_INCLUDE_TITLE_BAR;
  const colorGridLines = options.colorGridLines ?? DEFAULT_COLOR_GRID_LINES;
  const title = options.title ?? DEFAULT_SHEET_TITLE;

  if (includeTitleBar) {
    const titleFit =
      theme.kind === 'legacy'
        ? evaluateSheetTitle(title, deriveTitleBarRect(template))
        : evaluateSheetTitle(
            title,
            deriveTitleBarRect(template),
            theme.titleFont,
          );

    if (!titleFit.fits) {
      throw new SheetTitleNotReadyError(titleFit);
    }
  }

  const document = await PDFDocument.create();
  document.setTitle(SHEET_PDF_TITLE);
  document.setCreator('GuessBoard');
  document.setProducer('GuessBoard');

  let font: PDFFont;
  let themedFonts: Partial<Record<PrintFontId, PDFFont>> | null = null;

  if (theme.kind === 'legacy') {
    font = await document.embedFont(StandardFonts.Helvetica);
  } else {
    document.registerFontkit(fontkit);
    font = await document.embedFont(StandardFonts.Helvetica);

    try {
      const requiredFontIds = getRequiredThemeFontIds(theme);
      const assets = validateThemeFontAssets(themeFontAssets, requiredFontIds);
      const faces: Partial<Record<PrintFontId, PDFFont>> = {
        helvetica: font,
      };

      for (const fontId of requiredFontIds) {
        const bytes = assets[fontId];

        if (!bytes) {
          throw new ThemeFontUnavailableError([fontId]);
        }

        faces[fontId] = await document.embedFont(bytes, { subset: true });
      }

      themedFonts = faces;
    } catch (error) {
      if (error instanceof ThemeFontUnavailableError) {
        throw error;
      }

      throw new ThemeFontUnavailableError(undefined, error);
    }
  }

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
    const page = document.addPage([
      transform.toPdfLength(A4_LANDSCAPE.width),
      transform.toPdfLength(A4_LANDSCAPE.height),
    ]);

    if (theme.kind === 'legacy') {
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

      for (const operation of operations) {
        drawOperation(document, page, font, operation, embeddedImages);
      }
    } else {
      const plan = buildThemedSheetPlan(scene, theme, {
        characters: options.characters,
        images: options.images,
        includeCutMarks: options.includeCutMarks,
        includeTitleBar,
        colorGridLines,
        title,
        cropTargets,
        labelTargets,
      });
      drawThemedPlan(
        document,
        page,
        transform,
        plan,
        themedFonts!,
        embeddedImages,
      );
    }
  }

  return document.save();
}

async function resolveThemeFontAssets(
  theme: ThemedSheetThemeDefinition,
  options: CreateSheetPdfOptions,
): Promise<ThemeFontAssets> {
  const requiredFontIds = getRequiredThemeFontIds(theme);

  if (options.themeFonts) {
    return validateThemeFontAssets(options.themeFonts, requiredFontIds);
  }

  const loader = options.loadThemeFonts ?? loadThemeFontAssets;

  try {
    const assets = await loader(theme);
    return validateThemeFontAssets(assets, requiredFontIds);
  } catch (error) {
    if (error instanceof ThemeFontUnavailableError) {
      throw error;
    }

    throw new ThemeFontUnavailableError(requiredFontIds, error);
  }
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

function drawThemedPlan(
  document: PDFDocument,
  page: PDFPage,
  transform: PdfTransform,
  plan: ThemedSheetPlan,
  fonts: Partial<Record<PrintFontId, PDFFont>>,
  embeddedImages: Map<string, PDFImage>,
) {
  const originX = transform.toPdfLength(transform.offsetX);
  const originY = transform.toPdfLength(
    transform.paper.height - transform.offsetY,
  );
  const pathScale = transform.toPdfLength(1);
  let activeClipKey: string | null = null;

  function closeClip() {
    if (activeClipKey !== null) {
      page.pushOperators(popGraphicsState());
      activeClipKey = null;
    }
  }

  for (const operation of plan.operations) {
    const nextClipKey = operation.clipRect ? rectKey(operation.clipRect) : null;

    if (nextClipKey !== activeClipKey) {
      closeClip();

      if (operation.clipRect) {
        const clipRect = transform.toPdfRect(operation.clipRect);
        page.pushOperators(
          pushGraphicsState(),
          rectangle(clipRect.x, clipRect.y, clipRect.width, clipRect.height),
          clip(),
          endPath(),
        );
        activeClipKey = nextClipKey;
      }
    }

    drawThemedOperation(
      document,
      page,
      transform,
      originX,
      originY,
      pathScale,
      operation,
      fonts,
      embeddedImages,
    );
  }

  closeClip();
}

function drawThemedOperation(
  document: PDFDocument,
  page: PDFPage,
  transform: PdfTransform,
  originX: number,
  originY: number,
  pathScale: number,
  operation: ThemedSheetOperation,
  fonts: Partial<Record<PrintFontId, PDFFont>>,
  embeddedImages: Map<string, PDFImage>,
) {
  if (operation.kind === 'path') {
    const needsJoinState =
      operation.lineJoin === 'round' || operation.lineJoin === 'bevel';

    if (needsJoinState) {
      page.pushOperators(
        pushGraphicsState(),
        setLineJoin(
          operation.lineJoin === 'round'
            ? LineJoinStyle.Round
            : LineJoinStyle.Bevel,
        ),
      );
    }

    page.drawSvgPath(themePathToSvgPath(operation.commands), {
      x: originX,
      y: originY,
      scale: pathScale,
      color: operation.fill
        ? rgb(operation.fill.r, operation.fill.g, operation.fill.b)
        : undefined,
      borderColor: operation.stroke
        ? rgb(operation.stroke.r, operation.stroke.g, operation.stroke.b)
        : undefined,
      borderWidth: operation.stroke ? (operation.strokeWidth ?? 0) : undefined,
      borderLineCap:
        operation.lineCap === 'round'
          ? LineCapStyle.Round
          : operation.lineCap === 'square'
            ? LineCapStyle.Projecting
            : operation.lineCap === 'butt'
              ? LineCapStyle.Butt
              : undefined,
    });

    if (needsJoinState) {
      page.pushOperators(popGraphicsState());
    }
    return;
  }

  if (operation.kind === 'rect') {
    const rect = transform.toPdfRect(operation.rect);

    if (operation.fill) {
      page.drawRectangle({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        color: rgb(operation.fill.r, operation.fill.g, operation.fill.b),
      });
    } else if (operation.stroke) {
      page.drawRectangle({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        borderColor: rgb(
          operation.stroke.r,
          operation.stroke.g,
          operation.stroke.b,
        ),
        borderWidth: transform.toPdfLength(operation.strokeWidth ?? 0),
      });
    }
    return;
  }

  if (operation.kind === 'line') {
    page.drawLine({
      start: transform.toPdfPoint(operation.start),
      end: transform.toPdfPoint(operation.end),
      thickness: transform.toPdfLength(operation.thickness),
      color: rgb(operation.color.r, operation.color.g, operation.color.b),
    });
    return;
  }

  if (operation.kind === 'image') {
    const image = embeddedImages.get(operation.key);

    if (!image) {
      throw new Error(`Missing embedded image for ${operation.key}.`);
    }

    const rect = transform.toPdfRect(operation.rect);
    page.drawImage(image, {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    });
    return;
  }

  const textFont = fonts[operation.font];

  if (!textFont) {
    throw new ThemeFontUnavailableError(
      operation.font === 'helvetica' ? undefined : [operation.font],
    );
  }

  const center = transform.toPdfPoint(operation.center);
  const widthPt = transform.toPdfLength(operation.widthMm);
  const radians = (operation.rotation * Math.PI) / 180;
  const directionX = Math.cos(radians);
  const directionY = Math.sin(radians);

  page.drawText(operation.text, {
    x: center.x - (directionX * widthPt) / 2,
    y: center.y - (directionY * widthPt) / 2,
    size: operation.fontSizePt,
    font: textFont,
    color: rgb(operation.color.r, operation.color.g, operation.color.b),
    rotate: degrees(operation.rotation),
  });

  if (operation.url && operation.linkRect) {
    addLinkAnnotation(
      document,
      page,
      transform.toPdfRect(operation.linkRect),
      operation.url,
    );
  }
}

function rectKey(rect: Rect): string {
  return `${rect.x}|${rect.y}|${rect.width}|${rect.height}`;
}

function addLinkAnnotation(
  document: PDFDocument,
  page: PDFPage,
  rect: { x: number; y: number; width: number; height: number },
  url: string,
) {
  const { context } = document;
  const link = context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Link'),
    Rect: [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
    Border: [0, 0, 0],
    A: context.obj({
      Type: PDFName.of('Action'),
      S: PDFName.of('URI'),
      URI: PDFString.of(url),
    }),
  });

  page.node.addAnnot(context.register(link));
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
