import fs from 'fs';
import path from 'path';
import { AppError } from '../../common/errors/app-error';
import { getUploadsRoot } from '../../common/utils/uploads-path';
import type { ObjectStorage, StoredObjectStat } from './storage.types';

/**
 * Local disk driver — development/test default (and production only with
 * explicit STORAGE_ALLOW_EPHEMERAL_LOCAL=true when a durable volume is mounted).
 */
export class LocalDiskStorage implements ObjectStorage {
  readonly driver = 'local' as const;
  private readonly root: string;

  constructor(uploadsRoot?: string) {
    this.root = uploadsRoot ?? getUploadsRoot(path.join(__dirname, '..', '..'));
    if (!fs.existsSync(this.root)) {
      fs.mkdirSync(this.root, { recursive: true });
    }
  }

  getRoot(): string {
    return this.root;
  }

  private absoluteForKey(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.includes('..') || path.isAbsolute(normalized)) {
      throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
    }
    const absolute = path.resolve(this.root, normalized);
    const rootResolved = path.resolve(this.root);
    if (!absolute.startsWith(rootResolved + path.sep) && absolute !== rootResolved) {
      throw new AppError('Invalid document path.', 400, 'INVALID_IMAGE_PATH');
    }
    return absolute;
  }

  async putObject(key: string, body: Buffer, _contentType?: string): Promise<void> {
    const absolute = this.absoluteForKey(key);
    await fs.promises.mkdir(path.dirname(absolute), { recursive: true });
    await fs.promises.writeFile(absolute, body);
  }

  async getObject(key: string): Promise<Buffer> {
    const absolute = this.absoluteForKey(key);
    try {
      return await fs.promises.readFile(absolute);
    } catch {
      throw new AppError('Document not found.', 404, 'NOT_FOUND');
    }
  }

  async exists(key: string): Promise<boolean> {
    const stat = await this.stat(key);
    return stat != null;
  }

  async stat(key: string): Promise<StoredObjectStat | null> {
    try {
      const absolute = this.absoluteForKey(key);
      const info = await fs.promises.stat(absolute);
      if (!info.isFile()) return null;
      return { size: info.size };
    } catch {
      return null;
    }
  }

  resolveLocalAbsolutePath(key: string): string | null {
    return this.absoluteForKey(key);
  }
}
