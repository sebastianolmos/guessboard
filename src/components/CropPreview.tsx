import type { CSSProperties } from 'react';
import styles from '../App.module.css';
import type { Rect, Size } from '../domain/primitives';

interface CropPreviewProps {
  label: string;
  alt: string;
  imageUrl: string;
  source: Size;
  rect: Rect;
  aspect: number;
}

export function CropPreview({
  label,
  alt,
  imageUrl,
  source,
  rect,
  aspect,
}: CropPreviewProps) {
  const imageStyle: CSSProperties = {
    left: `${(-rect.x / rect.width) * 100}%`,
    top: `${(-rect.y / rect.height) * 100}%`,
    width: `${(source.width / rect.width) * 100}%`,
    height: `${(source.height / rect.height) * 100}%`,
  };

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
    </figure>
  );
}
