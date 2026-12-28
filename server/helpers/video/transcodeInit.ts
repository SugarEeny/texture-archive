import type { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { buildHlsArgs, SEGMENT_SECONDS } from './transcodeArgs';
import type { SpawnFn, TranscodePlan } from './transcodeSession';
import { HttpError } from '../HttpError';
import { logger } from '../logger';

export const READY_TIMEOUT_MS = 30_000;
/** 控える init.mp4 の数（1 つ 1〜2KB） */
const MAX_INITS = 64;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * file が出来るまで待つ。stopped が真なら 503（manager の shutdown 後）、alive が偽なら
 * 待たずに 502（変換が出来上がる前に終わった・待っていたセッションが入れ替わった）
 */
export async function waitForFile(
  file: string,
  opts: { alive?: () => boolean; stopped?: () => boolean } = {}
): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return;
    if (opts.stopped?.()) throw new HttpError(503, 'Transcoder stopped');
    if (opts.alive && !opts.alive()) throw new HttpError(502, 'Transcode failed');
    await sleep(120);
  }
  throw new HttpError(504, 'Transcode timeout');
}

/** 0 から作った init.mp4 の控え。key ごと・上限を超えたら最も長く使っていないものを捨てる */
export class InitCache {
  private map = new Map<string, Buffer>();

  get(key: string): Buffer | undefined {
    const buf = this.map.get(key);
    if (buf) {
      this.map.delete(key);
      this.map.set(key, buf);
    }
    return buf;
  }

  set(key: string, buf: Buffer): void {
    this.map.delete(key);
    this.map.set(key, buf);
    if (this.map.size > MAX_INITS) this.map.delete(this.map.keys().next().value as string);
  }

  delete(key: string): void {
    this.map.delete(key);
  }
}

export interface InitAsideOptions {
  rootDir: string;
  key: string;
  plan: TranscodePlan;
  /** CPU の引数（plan.fallback）で変換する */
  useFallback: boolean;
  ffmpeg: string;
  spawnFn: SpawnFn;
  /** 作業中の dir → ffmpeg。使用中の dir の判定と shutdown での停止に使う */
  running: Map<string, ChildProcess>;
  stopped: () => boolean;
}

/**
 * init のためだけに 0 から短く変換する。セッションには数えず、作り終えたら止めて片付ける。
 * 途中から作った init は edit list に開始位置ぶんの空白が入るので、0 から作ったものを返す
 */
export async function produceInitAside(o: InitAsideOptions): Promise<Buffer> {
  const dir = path.join(o.rootDir, `${o.key.replace(/[^\w-]/g, '_')}_init_${Date.now()}`);
  await fs.promises.mkdir(dir, { recursive: true });
  const video = o.useFallback && o.plan.fallback ? o.plan.fallback : o.plan;
  const proc = o.spawnFn(
    o.ffmpeg,
    buildHlsArgs({
      inputPath: o.plan.inputPath,
      startIndex: 0,
      segmentSeconds: SEGMENT_SECONDS,
      videoInputArgs: video.videoInputArgs,
      videoEncodeArgs: video.videoEncodeArgs,
      outDir: dir,
      audioTrackIndex: o.plan.audioTrackIndex
    })
  );
  let exited = false;
  proc.on('error', (e) => logger.error('video', 'Failed to spawn ffmpeg (init)', e));
  proc.on('exit', () => (exited = true));
  o.running.set(dir, proc);
  try {
    await waitForFile(path.join(dir, 'seg_0.m4s'), { alive: () => !exited, stopped: o.stopped });
    return await fs.promises.readFile(path.join(dir, 'init.mp4'));
  } finally {
    if (!exited) proc.kill('SIGKILL');
    o.running.delete(dir);
    await fs.promises.rm(dir, { recursive: true, force: true }).catch((err) => {
      logger.warn('video', 'Failed to delete the temporary init directory', { dir, err });
    });
  }
}
