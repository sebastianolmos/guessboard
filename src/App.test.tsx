import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { downloadPdf } from './browser/downloadPdf';
import { createCalibrationPdf } from './pdf/calibrationPdf';

vi.mock('./pdf/calibrationPdf', () => ({
  createCalibrationPdf: vi.fn(),
}));

vi.mock('./browser/downloadPdf', () => ({
  downloadPdf: vi.fn(),
}));

const mockedCreateCalibrationPdf = vi.mocked(createCalibrationPdf);
const mockedDownloadPdf = vi.mocked(downloadPdf);

describe('App shell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the Spanish GuessBoard purpose inside a main region', () => {
    render(<App />);

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'GuessBoard' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Crea tus propias hojas de personajes/i),
    ).toBeInTheDocument();
  });

  it('downloads the calibration PDF from an empty session', async () => {
    const pdf = new Uint8Array([37, 80, 68, 70]);
    mockedCreateCalibrationPdf.mockResolvedValue(pdf);
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Descargar calibración PDF' }),
    );

    await waitFor(() => {
      expect(mockedDownloadPdf).toHaveBeenCalledWith(
        pdf,
        'guessboard-calibracion.pdf',
      );
    });
    expect(
      await screen.findByText(/PDF descargado\. Imprímelo al 100 %/i),
    ).toBeInTheDocument();
  });
});
