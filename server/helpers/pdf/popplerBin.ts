import { execFile } from 'child_process';
import { promisify } from 'util';
import { logger } from '../logger';

const execFileAsync = promisify(execFile);

// ── バイナリパス解決（env で上書き可） ───────────────────────────
export const getPdftoppmPath = () => process.env.PDFTOPPM_PATH ?? 'pdftoppm';
export const getPdfinfoPath = () => process.env.PDFINFO_PATH ?? 'pdfinfo';
export const getPdfimagesPath = () => process.env.PDFIMAGES_PATH ?? 'pdfimages';

// ── spawn 同時実行を最大 2 に制限するセマフォ ─────────────────────
const MAX_CONCURRENCY = 2;
let running = 0;
const queue: Array<() => void> = [];

export async function withPopplerSemaphore<T>(fn: () => Promise<T>): Promise<T> {
  await new Promise<void>((resolve) => {
    if (running < MAX_CONCURRENCY) {
      running++;
      resolve();
    } else {
      queue.push(resolve);
    }
  });
  try {
    return await fn();
  } finally {
    running--;
    const next = queue.shift();
    if (next) {
      running++;
      next();
    }
  }
}

// ── サーバ起動時の存在チェック ────────────────────────────────────
export async function checkPopplerAvailable(): Promise<void> {
  try {
    await execFileAsync(getPdfinfoPath(), ['-v'], { maxBuffer: 1024 * 1024 });
  } catch {
    logger.warn(
      'poppler',
      'pdfinfo not found — PDF support unavailable. Install poppler-utils (brew install poppler / apk add poppler-utils)'
    );
  }
}
