import { execFile } from 'child_process';
import { promisify } from 'util';
import { getPdfinfoPath, getPdfimagesPath, withPopplerSemaphore } from './popplerBin';

const execFileAsync = promisify(execFile);

const PDF_MAX_BUFFER = 10 * 1024 * 1024; // 10 MB

// ── 純粋パース関数（テスト容易） ──────────────────────────────────

export function parsePdfinfoPages(stdout: string): number {
  const match = stdout.match(/^Pages:\s+(\d+)/m);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * `pdfimages -list` の stdout を解析してページごとの最大画像寸法を返す。
 * ページに複数画像がある場合は長辺が最大のものを採用。
 * 画像のないページ（ベクター/テキスト）はエントリなし → 呼び出し側で既定値を補う。
 */
export function parsePdfimagesSizes(
  stdout: string
): Map<number, { width: number; height: number }> {
  const result = new Map<number, { width: number; height: number }>();
  for (const line of stdout.split('\n')) {
    const parts = line.trim().split(/\s+/);
    // ヘッダ行・区切り行は数値でない → スキップ
    if (parts.length < 5) continue;
    const pageNum = parseInt(parts[0], 10);
    if (Number.isNaN(pageNum)) continue;
    const width = parseInt(parts[3], 10);
    const height = parseInt(parts[4], 10);
    if (Number.isNaN(width) || Number.isNaN(height)) continue;

    const existing = result.get(pageNum);
    if (!existing || Math.max(width, height) > Math.max(existing.width, existing.height)) {
      result.set(pageNum, { width, height });
    }
  }
  return result;
}

// ── poppler 呼び出し ──────────────────────────────────────────────

export async function getPdfPageCount(pdfPath: string): Promise<number> {
  const { stdout } = await withPopplerSemaphore(() =>
    execFileAsync(getPdfinfoPath(), [pdfPath], { maxBuffer: PDF_MAX_BUFFER })
  );
  return parsePdfinfoPages(stdout);
}

export async function getPdfPageImageSizes(
  pdfPath: string
): Promise<Map<number, { width: number; height: number }>> {
  const { stdout } = await withPopplerSemaphore(() =>
    execFileAsync(getPdfimagesPath(), ['-list', pdfPath], { maxBuffer: PDF_MAX_BUFFER })
  );
  return parsePdfimagesSizes(stdout);
}
