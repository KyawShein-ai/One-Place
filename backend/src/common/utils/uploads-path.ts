import path from 'path';

/**
 * Shared uploads root used by multer storage and static file serving.
 * Must stay relative to the compiled/runtime location of `src/` (or `dist/src/`).
 */
export function getUploadsRoot(fromDirname: string): string {
  // fromDirname examples:
  // - .../src/modules/upload  → .../src/uploads
  // - .../src                 → .../src/uploads
  const isUploadModule = fromDirname.replace(/\\/g, '/').includes('/modules/upload');
  return isUploadModule
    ? path.join(fromDirname, '..', '..', 'uploads')
    : path.join(fromDirname, 'uploads');
}
