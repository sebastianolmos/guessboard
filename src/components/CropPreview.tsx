import type { CSSProperties } from 'react';
import styles from '../App.module.css';
import { LABEL_BASE_FONT_SIZE_PT, type LabelFit } from '../domain/nameFit';
import type { Rect, Size } from '../domain/primitives';

interface CropPreviewProps {
  label: string;
  labelAriaLabel?: string;
  alt: string;
  imageUrl: string;
  source: Size;
  rect: Rect;
  aspect: number;
  labelFit?: LabelFit;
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
}: CropPreviewProps) {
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
      <figcaption className={styles.previewLabel}>{label}</figcaption>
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
          role="group"
          aria-label={labelAriaLabel}
        >
          {labelFit.fits ? (
            <span
              className={styles.printLabelText}
              style={{ fontSize: `${labelFontSize}rem` }}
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
    </figure>
  );
}
