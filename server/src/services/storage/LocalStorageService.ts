import fs from 'fs';
import path from 'path';
import { StorageService } from './StorageService';
import { env } from '../../config/env';

export class LocalStorageService implements StorageService {
  private baseDir: string;

  constructor() {
    this.baseDir = path.resolve(env.UPLOAD_DIR);
    this.ensureDir();
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  async save(sourcePath: string, fileName: string): Promise<string> {
    const destPath = path.join(this.baseDir, fileName);
    // If source and dest are the same (multer already saved it), just return the stored path
    if (path.resolve(sourcePath) !== path.resolve(destPath)) {
      fs.copyFileSync(sourcePath, destPath);
    }
    return fileName;
  }

  async delete(storedPath: string): Promise<void> {
    const fullPath = this.getAbsolutePath(storedPath);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  }

  getAbsolutePath(storedPath: string): string {
    // storedPath is just the filename
    return path.join(this.baseDir, storedPath);
  }

  getServeUrl(storedPath: string): string {
    return `/api/pdfs/file/${storedPath}`;
  }
}

export const storageService = new LocalStorageService();
