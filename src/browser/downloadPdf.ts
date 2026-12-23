import { downloadBlob } from './downloadFile';

export function downloadPdf(bytes: Uint8Array, filename: string): void {
  downloadBlob(
    new Blob([bytes.slice()], { type: 'application/pdf' }),
    filename,
  );
}
