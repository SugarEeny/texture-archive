import * as fs from 'fs';
import { spawn } from 'child_process';
import { resolvedFfmpegPath } from '../../video/ffmpegConfig';
import { PEAKS_BUCKET_MICROS } from '../../../../src/types/waveform';
import { PeaksAccumulator } from './peaksAccumulator';
import { encodePeaks } from './peaksFormat';
import { FULL_SAMPLE_RATE, FULL_SAMPLES_PER_BUCKET } from './peaksArgs';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

/**
 * 全体 peaks の生成を実行する。`args` は ffmpeg 引数（PCM を標準出力へ）、
 * 成功したら `outPath` へ .peaks を書いていること。テストはフェイクを差し込む。
 */
export type PeaksRunner = (job: {
  args: string[];
  outPath: string;
  timeoutMs: number;
}) => Promise<void>;

/** ffmpeg を起動して PCM を逐次集計し、.peaks を outPath へ書く */
export const defaultPeaksRunner: PeaksRunner = ({ args, outPath, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const acc = PeaksAccumulator.fixed(FULL_SAMPLES_PER_BUCKET);
    const timer = setTimeout(() => proc.kill('SIGKILL'), timeoutMs);
    timer.unref?.();
    proc.stdout.on('data', (chunk: Buffer) => acc.push(chunk));
    proc.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`ffmpeg peaks failed (code ${code})`));
      if (acc.totalSamples === 0) return reject(new Error('ffmpeg peaks: 音声が空'));
      const body = encodePeaks({
        bucketMicros: PEAKS_BUCKET_MICROS,
        durationMs: Math.round((acc.totalSamples * 1000) / FULL_SAMPLE_RATE),
        data: acc.finish()
      });
      fs.promises.writeFile(outPath, body).then(() => resolve(), reject);
    });
  });

/**
 * 窓 peaks: ffmpeg の PCM をメモリ上で n 区間へ集計して返す（ディスクに残さない）。
 * `signal` が abort されたら ffmpeg を SIGKILL して reject する（クライアント切断用）。
 */
export function runWindowPeaks(o: {
  args: string[];
  totalSamples: number;
  n: number;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<Int8Array> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(new Error('aborted'));
    const proc = spawn(FFMPEG, o.args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const acc = PeaksAccumulator.forCount(o.totalSamples, o.n);
    const kill = () => proc.kill('SIGKILL');
    const timer = setTimeout(kill, o.timeoutMs);
    timer.unref?.();
    o.signal?.addEventListener('abort', kill, { once: true });
    const done = () => {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', kill);
    };
    proc.stdout.on('data', (chunk: Buffer) => acc.push(chunk));
    proc.on('error', (e) => {
      done();
      reject(e);
    });
    proc.on('close', (code) => {
      done();
      if (o.signal?.aborted) return reject(new Error('aborted'));
      if (code !== 0) return reject(new Error(`ffmpeg window peaks failed (code ${code})`));
      resolve(acc.finish());
    });
  });
}
