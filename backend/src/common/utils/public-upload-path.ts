import { AppError } from '../errors/app-error';

/** Shared rules for product listing image URLs (not private documents). */
export function isAllowedProductImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/uploads/private')) {
    return false;
  }
  return (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://127.0.0.1/') ||
    trimmed.startsWith('http://localhost/')
  );
}

export function assertPublicProductImages(images: string[] | undefined): void {
  if (!images?.length) return;
  for (const image of images) {
    if (!isAllowedProductImageUrl(image)) {
      throw new AppError(
        'Private document paths cannot be used as product images.',
        400,
        'PRIVATE_PATH_NOT_ALLOWED',
      );
    }
  }
}
