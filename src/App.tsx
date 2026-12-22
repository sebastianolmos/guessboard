import { useState } from 'react';
import styles from './App.module.css';
import { downloadPdf } from './browser/downloadPdf';
import { createCalibrationPdf } from './pdf/calibrationPdf';

type DownloadStatus = 'idle' | 'working' | 'done' | 'error';

export default function App() {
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
    <main className={styles.shell}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Editor de hojas de personajes</p>
        <h1 className={styles.title}>GuessBoard</h1>
        <p className={styles.purpose}>
          Crea tus propias hojas de personajes con fotos, nombres y un diseño
          listo para imprimir en casa. Todo el trabajo se queda en tu
          dispositivo.
        </p>

        <section
          className={styles.calibration}
          aria-labelledby="calibration-heading"
        >
          <h2 id="calibration-heading" className={styles.sectionTitle}>
            Página de calibración
          </h2>
          <p className={styles.sectionText}>
            Descarga una hoja de prueba para comprobar la escala de impresión
            antes de crear tus personajes.
          </p>
          <button
            type="button"
            className={styles.button}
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
      </div>
    </main>
  );
}
