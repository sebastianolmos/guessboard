export function createThumbnailUrl(thumbnail: Blob): string {
  return URL.createObjectURL(thumbnail);
}

export function revokeThumbnailUrl(url: string): void {
  URL.revokeObjectURL(url);
}
