import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getPdftoppmPath, withPopplerSemaphore } from './popplerBin';
import { getPdfPageCount } from './pdfInfo';

const execFileAsync = promisify(execFile);

// PNG はフル解像度なので 64 MB あれば 2048px でも十分
const RENDER_MAX_BUFFER = 64 * 1024 * 1024;

/**
 * PDF の指定ページを PNG Buffer としてレンダリングする。
 *
 * - `longEdge` は出力画像の長辺 px。pdftoppm の `-scale-to` に渡す。
 *   呼び出し側が min(2048, nativeLongEdge) を計算してから渡すこと。
 * - 一時ディレクトリを使用して stdout ではなくファイル経由で取得する。
 *   （pdftoppm の stdout 書き出しはプラットフォームによって非対応のため）
 */
export async function renderPdfPage(
  pdfPath: string,
  pageNumber: number,
  longEdge: number
): Promise<Buffer> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new Error(`pageNumber must be a positive integer (got ${pageNumber})`);
  }

  const totalPages = await getPdfPageCount(pdfPath);
  if (pageNumber > totalPages) {
    throw new Error(`pageNumber ${pageNumber} exceeds totalPages ${totalPages}`);
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-pdf-'));
  try {
    const outPrefix = path.join(tmpDir, 'page');
    // -singlefile により出力ファイルは `${outPrefix}.png`（ページ番号サフィックスなし）
    await withPopplerSemaphore(() =>
      execFileAsync(
        getPdftoppmPath(),
        [
          '-png',
          '-singlefile',
          '-f',
          String(pageNumber),
          '-l',
          String(pageNumber),
          '-scale-to',
          String(longEdge),
          pdfPath,
          outPrefix
        ],
        { maxBuffer: RENDER_MAX_BUFFER }
      )
    );
    return await fs.promises.readFile(`${outPrefix}.png`);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
}
