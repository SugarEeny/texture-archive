/**
 * ffmpeg を実際に走らせて音声・動画を作る（引数は avArgs.ts）。
 * 一時ファイルに書いてから rename するので、途中で落ちても中途半端なファイルは残らない。
 */
import { spawn } from 'child_process';
import { mkdir, rename, rm } from 'fs/promises';
import path from 'path';
import { createRequire } from 'module';
import { logger } from '../../server/helpers/logger';
import { buildAudioArgs, buildVideoArgs, type AudioArgsInput, type VideoArgsInput } from './avArgs';

const MOD = 'seedAv';
const STDERR_TAIL = 2000;

/** 同梱の ffmpeg-static のパス（FFMPEG_PATH env があればそちら）。解決できなければ null */
export function defaultFfmpegPath(): string | null {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    const found = createRequire(__filename)('ffmpeg-static') as string | null;
    return found ?? null;
  } catch {
    return null;
  }
}

/** `-version` を 1 回走らせて動くか確かめる。動けばそのパス、無ければ null */
export async function findFfmpeg(
  candidate: string | null = defaultFfmpegPath()
): Promise<string | null> {
  if (!candidate) return null;
  return new Promise((resolve) => {
    const child = spawn(candidate, ['-version'], { stdio: 'ignore' });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 ? candidate : null));
  });
}

/** ffmpeg を走らせる。非 0 終了は stderr の末尾つきで reject */
export function runFfmpeg(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let tail = '';
    child.stderr.on('data', (chunk: Buffer) => {
      tail = (tail + chunk.toString()).slice(-STDERR_TAIL);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg が終了コード ${code} で失敗: ${tail.trim()}`));
    });
  });
}

/** 一時パス（拡張子を保つ。ffmpeg は拡張子で出力形式を決める） */
function tmpPathOf(outPath: string): string {
  const ext = path.extname(outPath);
  return `${outPath.slice(0, outPath.length - ext.length)}.tmp-${process.pid}${ext}`;
}

async function runToTemp(
  bin: string,
  outPath: string,
  build: (tmp: string) => string[]
): Promise<void> {
  await mkdir(path.dirname(outPath), { recursive: true });
  const tmp = tmpPathOf(outPath);
  try {
    await runFfmpeg(bin, build(tmp));
    await rename(tmp, outPath);
  } catch (err) {
    await rm(tmp, { force: true });
    logger.error(MOD, `生成に失敗: ${outPath}`, { error: String(err) });
    throw err;
  }
}

export function generateAudio(bin: string, input: AudioArgsInput): Promise<void> {
  return runToTemp(bin, input.outPath, (tmp) => buildAudioArgs({ ...input, outPath: tmp }));
}

export function generateVideo(bin: string, input: VideoArgsInput): Promise<void> {
  return runToTemp(bin, input.outPath, (tmp) => buildVideoArgs({ ...input, outPath: tmp }));
}
