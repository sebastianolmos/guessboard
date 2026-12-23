import type { CSSProperties } from 'react';
import styles from '../App.module.css';
import { LABEL_BASE_FONT_SIZE_PT, type LabelFit } from '../domain/nameFit';
import { getThemedFontCss } from '../domain/printFonts';
import type { Rect, Size } from '../domain/primitives';
import {
  DEFAULT_SHEET_THEME,
  resolveSheetTheme,
  type SheetThemeSelection,
} from '../domain/sheetTheme';

interface CropPreviewProps {
  label: string;
  labelAriaLabel?: string;
  alt: string;
  imageUrl: string;
  source: Size;
  rect: Rect;
  aspect: number;
  labelFit?: LabelFit;
  theme?: SheetThemeSelection;
}

function colorToCss(color: { r: number; g: number; b: number }): string {
  return `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`;
}

export function CropPreview({
  label,
  labelAriaLabel,
  alt,
  imageUrl,
  source,
  rect,
  aspect,
  labelFit,
  theme = DEFAULT_SHEET_THEME,
}: CropPreviewProps) {
  const resolvedTheme = resolveSheetTheme(theme);
  const themed = resolvedTheme.kind === 'themed';
  const bandThemeStyle: CSSProperties | undefined = themed
    ? {
        backgroundColor: colorToCss(resolvedTheme.palette.captions),
        color: colorToCss(resolvedTheme.palette.nameInk),
      }
    : undefined;
  const themedFontCss = themed
    ? getThemedFontCss(resolvedTheme.nameFont)
    : null;
  const labelThemeStyle: CSSProperties | undefined = themed
    ? {
        fontFamily: themedFontCss!.fontFamily,
        fontWeight: themedFontCss!.fontWeight,
        fontStyle: themedFontCss!.fontStyle,
        color: colorToCss(resolvedTheme.palette.nameInk),
        fontKerning: 'none',
      }
    : undefined;
  const imageStyle: CSSProperties = {
    left: `${(-rect.x / rect.width) * 100}%`,
    top: `${(-rect.y / rect.height) * 100}%`,
    width: `${(source.width / rect.width) * 100}%`,
    height: `${(source.height / rect.height) * 100}%`,
  };
  const labelFontSize = labelFit?.fontSizePt
    ? Math.max(0.68, (labelFit.fontSizePt / LABEL_BASE_FONT_SIZE_PT) * 0.95)
    : 0.95;

  return (
    <figure className={styles.previewCard}>
      <div className={styles.previewFrame} style={{ aspectRatio: aspect }}>
        <img
          className={styles.previewImage}
          src={imageUrl}
          alt={alt}
          style={imageStyle}
          draggable={false}
        />
      </div>
      {labelFit ? (
        <div
          className={
            labelFit.fits
              ? styles.printLabelBand
              : `${styles.printLabelBand} ${styles.printLabelBandBlocked}`
          }
          style={labelFit.fits ? bandThemeStyle : undefined}
          data-theme={resolvedTheme.id}
          role="group"
          aria-label={labelAriaLabel}
        >
          {labelFit.fits ? (
            <span
              className={styles.printLabelText}
              style={{
                fontSize: `${labelFontSize}rem`,
                ...labelThemeStyle,
              }}
            >
              {labelFit.text}
            </span>
          ) : (
            <span className={styles.printLabelBlocker}>
              {labelFit.blocker?.shortMessage ?? 'Nombre no válido'}
            </span>
          )}
        </div>
      ) : null}
      <figcaption className={styles.previewLabel}>{label}</figcaption>
    </figure>
  );
}
