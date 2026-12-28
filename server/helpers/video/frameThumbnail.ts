import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import { resolvedFfmpegPath } from './ffmpegConfig';
import { resolveVideoFile } from './videoSource';
import { processThumbnail } from '../thumbnail';
import { buildContentPath, ensureDir } from '../storage';
import type { PrismaClient } from '../prismaClient';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

/**
 * 動画の指定 ms 地点から JPEG フレームを1枚抽出して Buffer で返す。
 *
 * @param options.timeoutMs 指定するとこの時間で ffmpeg を SIGKILL する。
 *   重複検出のバッチは数千本 × 16 フレームを回すので、1 本のハングで全体を
 *   止めないために要る。サムネイル生成（単発・ユーザー操作起点）は既定の
 *   タイムアウト無しのままで挙動を変えない。
 */
export function extractFrameJpeg(
  inputPath: string,
  ms: number,
  options?: { timeoutMs?: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      FFMPEG,
      [
        '-ss',
        String(ms / 1000),
        '-i',
        inputPath,
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:1'
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const chunks: Buffer[] = [];
    let timer: NodeJS.Timeout | undefined;
    if (options?.timeoutMs !== undefined && options.timeoutMs > 0) {
      timer = setTimeout(() => proc.kill('SIGKILL'), options.timeoutMs);
      timer.unref?.();
    }
    const done = (): void => {
      if (timer !== undefined) clearTimeout(timer);
    };
    proc.stdout.on('data', (c: Buffer) => chunks.push(c));
    proc.on('error', (e) => {
      done();
      reject(e);
    });
    proc.on('close', (code) => {
      done();
      const buf = Buffer.concat(chunks);
      // 尺を超える位置を指定すると code 0 のまま 0 バイトが返る。両方を見る
      if (code !== 0 || buf.length === 0)
        reject(new Error(`ffmpeg frame extract failed (code ${code})`));
      else resolve(buf);
    });
  });
}

/**
 * コンテンツの .frame-thumbs キャッシュを丸ごと削除する。
 * ファイル集合が変わった（ファイル削除・追加・rebuild）後の無効化に使う。
 * キャッシュディレクトリが存在しない場合は no-op。
 */
export async function clearFrameThumbCache(
  db: PrismaClient,
  dataDir: string,
  contentId: number
): Promise<void> {
  const cacheDir = path.join(await buildContentPath(contentId, dataDir, db), '.frame-thumbs');
  await fs.promises.rm(cacheDir, { recursive: true, force: true });
}

/**
 * 同 fileIndex で version が異なる（= 旧版の）キャッシュファイルを削除する。
 * v なし（レガシー `{fileIndex}_{ms}.webp`）も旧版として扱い削除する。
 * 同版・別 ms のファイル（ブックマーク用サムネ等）は保持する。
 */
async function pruneStaleFrameThumbs(
  cacheDir: string,
  fileIndex: number,
  safeVersion: string
): Promise<void> {
  if (!fs.existsSync(cacheDir)) return;
  const prefix = `${fileIndex}_`;
  const entries = await fs.promises.readdir(cacheDir);
  for (const name of entries) {
    if (!name.startsWith(prefix) || !name.endsWith('.webp')) continue;
    const stem = name.slice(0, -5); // ".webp" を除去
    const parts = stem.split('_');
    // parts: [fileIndex, ms] (v なし) or [fileIndex, ms, version] (v あり)
    const ver = parts.length >= 3 ? parts[parts.length - 1] : '';
    if (ver !== safeVersion) {
      await fs.promises.unlink(path.join(cacheDir, name)).catch(() => {});
    }
  }
}

/**
 * 指定コンテンツ・fileIndex・ms のフレームサムネイルを返す。
 * キャッシュキー: version ありは `{fileIndex}_{ms}_{version}.webp` / なしは `{fileIndex}_{ms}.webp`。
 * キャッシュ MISS 時に同 fileIndex の旧版（または v なしレガシーファイル）を prune してから生成する。
 */
export async function resolveFrameThumbnail(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  fileIndex: number,
  ms: number,
  version?: string
): Promise<string> {
  const resolved = await resolveVideoFile(db, dataDir, contentId, fileIndex);
  const cacheDir = path.join(await buildContentPath(contentId, dataDir, db), '.frame-thumbs');
  const safeV = version ? version.replace(/[^a-zA-Z0-9]/g, '') : '';
  const cacheFileName = safeV ? `${fileIndex}_${ms}_${safeV}.webp` : `${fileIndex}_${ms}.webp`;
  const cachePath = path.join(cacheDir, cacheFileName);
  if (fs.existsSync(cachePath)) return cachePath;

  if (safeV) await pruneStaleFrameThumbs(cacheDir, fileIndex, safeV);

  const jpeg = await extractFrameJpeg(resolved.absolutePath, ms);
  const webp = await processThumbnail(jpeg);

  ensureDir(cacheDir);
  const tmp = `${cachePath}.tmp`;
  await fs.promises.writeFile(tmp, webp);
  await fs.promises.rename(tmp, cachePath);
  return cachePath;
}
