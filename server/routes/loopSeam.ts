import { Router } from 'express';
import type { Request } from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { logger } from '../helpers/logger';
import { ffmpeg, resolvedFfmpegPath } from '../helpers/video/ffmpegConfig';
import { resolveVideoFile } from '../helpers/video/videoSource';
import { ScanSemaphore, withSem } from '../helpers/storage/usage/walk';
import { buildSeamArgs, planSeamPreview } from '../helpers/audio/seamPreview';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';
const SEAM_TIMEOUT_MS = 20_000;
/** 同時に走らせる ffmpeg の本数 */
const SEAM_CONCURRENCY = 2;

/** 非負整数クエリ（必須でなければ省略は 0）。不正は 400 */
function intQuery(req: Request, key: string, required: boolean): number {
  const raw = req.query[key];
  if (raw === undefined && !required) return 0;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new HttpError(400, `Invalid ${key}`);
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw new HttpError(400, `Invalid ${key}`);
  return n;
}

/** 音声ストリームの数。ffprobe 失敗は 0 扱い */
function countAudioStreams(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, meta) => {
      if (err || !meta) return resolve(0);
      resolve(meta.streams.filter((s) => s.codec_type === 'audio').length);
    });
  });
}

function runFfmpeg(args: string[], signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] });
    const timer = setTimeout(() => proc.kill('SIGKILL'), SEAM_TIMEOUT_MS);
    timer.unref?.();
    const onAbort = (): void => {
      proc.kill('SIGKILL');
    };
    signal.addEventListener('abort', onAbort, { once: true });
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    };
    proc.on('error', (e) => {
      done();
      reject(e);
    });
    proc.on('close', (code) => {
      done();
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg loop seam failed (code ${code})`));
    });
  });
}

/**
 * 区間の継ぎ目の試聴音声（[B−1秒, B) + [A, A+1秒) の約 2 秒の WAV）を返す。
 * 音声・動画作品のどちらも受ける。WAV の長さをヘッダに正しく書かせるため一時ファイルへ出し、
 * 読んだら必ず消す（ディスクに残さない）。
 */
export function createLoopSeamRouter(
  db: PrismaClient,
  dataDir: string,
  /** テスト用: 音声ストリーム数の取得（既定は ffprobe） */
  probeAudioCount: (filePath: string) => Promise<number> = countAudioStreams
) {
  const router = Router();
  const sem = new ScanSemaphore(SEAM_CONCURRENCY);

  router.get(
    '/contents/:id/loop-seam',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid id');
      const fileIndex = intQuery(req, 'fileIndex', false);
      const audioIndex = intQuery(req, 'audioIndex', false);
      const a = intQuery(req, 'a', true);
      const b = intQuery(req, 'b', true);

      const resolved = await resolveVideoFile(db, dataDir, id, fileIndex);
      const plan = planSeamPreview(a, b, resolved.durationMs);
      if (!plan) throw new HttpError(400, 'Invalid a/b');
      const audioCount = await probeAudioCount(resolved.absolutePath);
      if (audioIndex >= audioCount) throw new HttpError(404, 'Audio stream not found');

      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) abort.abort();
      });
      const wav = await withSem(sem, async () => {
        if (abort.signal.aborted) throw new Error('aborted');
        const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-loop-seam-'));
        const outPath = path.join(dir, 'seam.wav');
        try {
          await runFfmpeg(
            buildSeamArgs(resolved.absolutePath, plan, audioIndex, outPath),
            abort.signal
          );
          return await fs.promises.readFile(outPath);
        } catch (e) {
          logger.warn('loopSeam', 'seam preview failed', { id, error: String(e) });
          throw e;
        } finally {
          await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
        }
      });
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(wav);
    })
  );

  return router;
}
