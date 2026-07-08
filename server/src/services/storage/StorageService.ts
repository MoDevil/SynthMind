/**
 * StorageService — abstraction for file storage.
 * Swap LocalStorageService for S3StorageService or R2StorageService
 * without touching any other code.
 */
export interface StorageService {
  /** Save a file to storage. Returns the stored path/key. */
  save(sourcePath: string, fileName: string): Promise<string>;
  /** Delete a file from storage by its stored path/key. */
  delete(storedPath: string): Promise<void>;
  /** Get absolute filesystem path for serving (local only). */
  getAbsolutePath(storedPath: string): string;
  /** Get a URL or path for serving the file to clients. */
  getServeUrl(storedPath: string): string;
}
