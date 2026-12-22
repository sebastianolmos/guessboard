import { useState } from 'react';
import styles from '../App.module.css';
import { downloadPdf } from '../browser/downloadPdf';
import { createCalibrationPdf } from '../pdf/calibrationPdf';

type DownloadStatus = 'idle' | 'working' | 'done' | 'error';

export function CalibrationSection() {
  const [downloadStatus, setDownloadStatus] = useState<DownloadStatus>('idle');

  async function handleCalibrationDownload() {
    setDownloadStatus('working');

    try {
      const pdfBytes = await createCalibrationPdf();
      downloadPdf(pdfBytes, 'guessboard-calibracion.pdf');
      setDownloadStatus('done');
    } catch {
      setDownloadStatus('error');
    }
  }

  return (
    <section
      className={styles.calibration}
      aria-labelledby="calibration-heading"
    >
      <h3 id="calibration-heading" className={styles.sectionTitle}>
        Página de calibración
      </h3>
      <p className={styles.sectionText}>
        Descarga una hoja de prueba para comprobar la escala de impresión antes
        de crear tus personajes.
      </p>
      <button
        type="button"
        className={styles.primaryButton}
        onClick={() => void handleCalibrationDownload()}
        disabled={downloadStatus === 'working'}
        aria-describedby="calibration-status"
      >
        {downloadStatus === 'working'
          ? 'Generando PDF…'
          : 'Descargar calibración PDF'}
      </button>
      <p
        id="calibration-status"
        className={styles.status}
        role="status"
        aria-live="polite"
      >
        {downloadStatus === 'done'
          ? 'PDF descargado. Imprímelo al 100 % y mide los dos tramos de 100 mm.'
          : downloadStatus === 'error'
            ? 'No se pudo generar el PDF. Inténtalo de nuevo.'
            : ''}
      </p>
    </section>
  );
}
