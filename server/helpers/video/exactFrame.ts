import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolvedFfmpegPath } from './ffmpegConfig';
import { ScanSemaphore, withSem } from '../storage/usage/walk';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

/** pts の丸め誤差（ms 単位の指定を秒の浮動小数へ直す差）を吸収する幅 */
const EPS_SEC = 0.0005;
/** fps が分からない時の窓幅（秒） */
const FALLBACK_WINDOW_SEC = 0.25;
/** 出力の長辺（px） */
export const EXACT_FRAME_MAX_EDGE = 480;
export const EXACT_FRAME_TIMEOUT_MS = 20_000;
/** 同時に走らせる ffmpeg の本数 */
const exactFrameSemaphore = new ScanSemaphore(2);

export type ExactFrameSide = 'at' | 'before';

export interface ExactFramePlan {
  /** -ss（秒） */
  startSec: number;
  /** -t（秒） */
  durationSec: number;
}

/**
 * 「t に表示中のコマ」（at: pts ≤ t+0.5ms）/「t の直前のコマ」（before: pts < t−0.5ms）を
 * 窓の最後のコマとして取るための窓を決める純粋関数。窓が空（t=0 の before 等）なら null。
 * 窓幅 W は fps が分かれば 2 コマ分、不明なら 0.25 秒。
 */
export function planExactFrameWindow(
  tMs: number,
  side: ExactFrameSide,
  fps: number | null | undefined
): ExactFramePlan | null {
  const t = tMs / 1000;
  const windowSec = fps != null && fps > 0 ? 2 / fps : FALLBACK_WINDOW_SEC;
  const endSec = side === 'at' ? t + EPS_SEC : t - EPS_SEC;
  if (endSec <= 0) return null;
  const startSec = Math.max(0, t - windowSec);
  return { startSec, durationSec: endSec - startSec };
}

/** ffmpeg の引数列。窓の中の最後のコマだけが `-update 1` で outPath に残る */
export function buildExactFrameArgs(
  inputPath: string,
  plan: ExactFramePlan,
  outPath: string
): string[] {
  const e = EXACT_FRAME_MAX_EDGE;
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    // 入力シーク（既定の accurate_seek で、指定位置まで進んだコマだけが出力へ届く）
    '-ss',
    plan.startSec.toFixed(6),
    '-i',
    inputPath,
    '-map',
    '0:V:0',
    '-an',
    '-sn',
    // image2 の既定は CFR 化でコマを複製・間引くので、元の pts のまま通す
    '-fps_mode',
    'passthrough',
    '-vf',
    // -t は出力側の時間基準（既定 1/25 秒）に丸められてコマを取り違えるため、
    // 入力の時間基準で切る trim フィルタで窓の終わりを決める（pts < 終わり のコマだけ通す）
    `trim=end=${plan.durationSec.toFixed(6)},scale='min(${e},iw)':'min(${e},ih)':force_original_aspect_ratio=decrease`,
    '-update',
    '1',
    '-q:v',
    '3',
    '-y',
    outPath
  ];
}

/**
 * 窓の最後のコマを JPEG で返す。コマが無ければ null。
 * 一時ファイルは必ず消す。signal の abort で ffmpeg を SIGKILL する。
 */
export async function extractExactFrame(
  inputPath: string,
  tMs: number,
  side: ExactFrameSide,
  fps: number | null | undefined,
  signal?: AbortSignal
): Promise<Buffer | null> {
  const plan = planExactFrameWindow(tMs, side, fps);
  if (!plan) return null;
  return withSem(exactFrameSemaphore, async () => {
    if (signal?.aborted) throw new Error('aborted');
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-exact-frame-'));
    const outPath = path.join(dir, 'frame.jpg');
    try {
      await runFfmpeg(buildExactFrameArgs(inputPath, plan, outPath), signal);
      return await fs.promises.readFile(outPath).catch(() => null);
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
}

function runFfmpeg(args: string[], signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] });
    const timer = setTimeout(() => proc.kill('SIGKILL'), EXACT_FRAME_TIMEOUT_MS);
    timer.unref?.();
    const onAbort = (): void => {
      proc.kill('SIGKILL');
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    const done = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    proc.on('error', (e) => {
      done();
      reject(e);
    });
    proc.on('close', (code) => {
      done();
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exact frame failed (code ${code})`));
    });
  });
}
