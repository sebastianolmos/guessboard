import { StrictMode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { DecodedImage } from './browser/imageDecoder';

vi.mock('./browser/imageDecoder', () => ({
  decodeImageFile: vi.fn(),
}));

vi.mock('./browser/thumbnailUrls', () => ({
  createThumbnailUrl: vi.fn(() => 'blob:lifecycle-1'),
  revokeThumbnailUrl: vi.fn(),
}));

import { decodeImageFile } from './browser/imageDecoder';
import { revokeThumbnailUrl } from './browser/thumbnailUrls';

const mockedDecodeImageFile = vi.mocked(decodeImageFile);
const mockedRevokeThumbnailUrl = vi.mocked(revokeThumbnailUrl);

function decodedImage(): DecodedImage {
  return {
    format: 'jpeg',
    width: 1200,
    height: 800,
    thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
  };
}

function makeFile(name: string): File {
  return new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, {
    type: 'image/jpeg',
  });
}

describe('App store lifecycle', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('revokes thumbnail URLs when the owned store unmounts', async () => {
    mockedDecodeImageFile.mockResolvedValue(decodedImage());

    const { unmount } = render(<App />);

    fireEvent.change(
      (await screen.findByLabelText('Elegir imágenes')) as HTMLInputElement,
      { target: { files: [makeFile('foto.jpg')] } },
    );
    await screen.findByRole('heading', { level: 4, name: 'foto' });

    expect(mockedRevokeThumbnailUrl).not.toHaveBeenCalled();

    unmount();

    expect(mockedRevokeThumbnailUrl).toHaveBeenCalledWith('blob:lifecycle-1');
  });

  it('keeps the session across the StrictMode remount', async () => {
    mockedDecodeImageFile.mockResolvedValue(decodedImage());

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    fireEvent.change(
      (await screen.findByLabelText('Elegir imágenes')) as HTMLInputElement,
      { target: { files: [makeFile('foto.jpg')] } },
    );
    await screen.findByRole('heading', { level: 4, name: 'foto' });

    fireEvent.click(screen.getByRole('button', { name: 'Editor' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Editor' }),
    ).toBeInTheDocument();
  });
});
