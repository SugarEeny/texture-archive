import fs from 'fs';

/**
 * Ensure a directory exists, creating it if necessary
 */
export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Remove a directory if it is empty. No-op if the directory does not exist.
 */
export async function removeIfEmpty(dirPath: string): Promise<void> {
  try {
    const entries = await fs.promises.readdir(dirPath);
    if (entries.length === 0) {
      await fs.promises.rm(dirPath, { recursive: true, force: true });
    }
  } catch {
    // ディレクトリが存在しない場合など、エラーは無視
  }
}
