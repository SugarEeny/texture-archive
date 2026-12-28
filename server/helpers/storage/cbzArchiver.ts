import path from 'path';
import fs from 'fs';
import { ZipArchive } from 'archiver';
import { ensureDir } from './directory';
import { logger } from '../logger';

/** Image extensions that can be auto-archived into CBZ */
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'avif', 'svg']);

/**
 * sharp で直接読める画像（＝ cbz へ入れてよい画像）かどうか。
 * psd / clip はサーバー描画が要るため対象外（`renderedImage/renderedImageKinds.ts` の
 * `isRenderedImageFileName` を参照。cbz には入れない）
 */
export function isImageFileName(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return IMAGE_EXTENSIONS.has(ext);
}

/**
 * Archive image files into a .cbz (Comic Book Zip) file.
 *
 * Takes individual image files from a staging directory and creates a single .cbz archive
 * with UTF-8 filenames. Uses store mode (no compression) for speed since images are
 * already compressed. Original image files are deleted after successful archiving.
 *
 * Files are stored directly in basePath (no slot subfolder).
 *
 * @param basePath   - Content directory (absolute); cbz is placed here directly
 * @param tempFiles  - Array of temporary file paths with original names
 * @param outputName - Output filename (default: `content.cbz`)
 * @returns The absolute path of basePath (where the cbz resides)
 */
export async function archiveImagesToCbz(
  basePath: string,
  tempFiles: { path: string; originalName: string }[],
  outputName?: string
): Promise<string> {
  ensureDir(basePath);

  // Sort files by name for consistent ordering
  const sorted = [...tempFiles].sort((a, b) => a.originalName.localeCompare(b.originalName, 'ja'));

  const cbzPath = path.join(basePath, outputName ?? 'content.cbz');

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(cbzPath);
    const archive = new ZipArchive({
      zlib: { level: 0 } // Store mode — no compression for images
    });

    output.on('close', () => {
      // Clean up temp files after successful archive
      for (const file of tempFiles) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          // Ignore cleanup errors
        }
      }
      logger.info('cbzArchiver', `Created CBZ: ${cbzPath}`, {
        bytes: archive.pointer(),
        files: sorted.length
      });
      resolve(basePath);
    });

    archive.on('error', (err) => {
      reject(err);
    });

    archive.pipe(output);

    // Add each image file to the archive with its original name (UTF-8)
    for (const file of sorted) {
      archive.file(file.path, { name: file.originalName });
    }

    archive.finalize();
  });
}
