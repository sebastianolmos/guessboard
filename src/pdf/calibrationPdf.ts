import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { buildCalibrationScene } from '../domain/calibration';
import {
  buildCalibrationDrawing,
  type CalibrationDrawingOperation,
} from '../domain/calibrationDrawing';
import { createPdfTransform } from '../domain/pdfTransform';
import { GUESSBOARD_TEMPLATE, type BoardTemplate } from '../domain/template';

export async function createCalibrationPdf(
  template: BoardTemplate = GUESSBOARD_TEMPLATE,
): Promise<Uint8Array> {
  const scene = buildCalibrationScene(template);
  const transform = createPdfTransform(template.sheet, scene.paper);
  const operations = buildCalibrationDrawing(scene, transform);
  const document = await PDFDocument.create();

  document.setTitle('GuessBoard calibration');
  document.setCreator('GuessBoard');
  document.setProducer('GuessBoard');

  const page = document.addPage([
    transform.toPdfLength(scene.paper.width),
    transform.toPdfLength(scene.paper.height),
  ]);
  const font = await document.embedFont(StandardFonts.Helvetica);

  for (const operation of operations) {
    drawOperation(page, font, operation);
  }

  return document.save();
}

function drawOperation(
  page: PDFPage,
  font: PDFFont,
  operation: CalibrationDrawingOperation,
) {
  if (operation.kind === 'line') {
    page.drawLine({
      start: operation.start,
      end: operation.end,
      thickness: operation.thickness,
      color: rgb(operation.color.r, operation.color.g, operation.color.b),
      ...(operation.dashArray
        ? { dashArray: operation.dashArray, dashPhase: 0 }
        : {}),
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
      ...(operation.dashArray
        ? {
            borderDashArray: operation.dashArray,
            borderDashPhase: 0,
          }
        : {}),
    });
    return;
  }

  if (operation.kind === 'circle') {
    page.drawCircle({
      x: operation.center.x,
      y: operation.center.y,
      size: operation.radius,
      borderWidth: operation.borderThickness,
      borderColor: rgb(
        operation.borderColor.r,
        operation.borderColor.g,
        operation.borderColor.b,
      ),
    });
    return;
  }

  const width = font.widthOfTextAtSize(operation.text, operation.size);
  const height = font.heightAtSize(operation.size);
  const radians = (operation.rotation * Math.PI) / 180;
  const localX = -width / 2;
  const localY = -height / 2;
  const x =
    operation.center.x +
    localX * Math.cos(radians) -
    localY * Math.sin(radians);
  const y =
    operation.center.y +
    localX * Math.sin(radians) +
    localY * Math.cos(radians);

  page.drawText(operation.text, {
    x,
    y,
    size: operation.size,
    font,
    color: rgb(operation.color.r, operation.color.g, operation.color.b),
    rotate: degrees(operation.rotation),
  });
}
