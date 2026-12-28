import { Router } from 'express';
import type { Request } from 'express';
import * as fs from 'fs';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { logger } from '../helpers/logger';
import { ffmpeg } from '../helpers/video/ffmpegConfig';
import { resolveVideoFile } from '../helpers/video/videoSource';
import { ScanSemaphore, withSem } from '../helpers/storage/usage/walk';
import { PEAKS_BUCKET_MICROS, type PeaksResponse } from '../../src/types/waveform';
import {
  contentIdOfPeaksName,
  peaksFileName,
  type PeaksCache
} from '../helpers/audio/peaks/peaksCache';
import {
  buildFullPeaksArgs,
  buildWindowPeaksArgs,
  WINDOW_SAMPLE_RATE
} from '../helpers/audio/peaks/peaksArgs';
import { parseWindowQuery } from '../helpers/audio/peaks/peaksWindow';
import { encodePeaks } from '../helpers/audio/peaks/peaksFormat';
import { runWindowPeaks } from '../helpers/audio/peaks/peaksRunner';

/** クライアントへの次回ポーリング推奨間隔（ms） */
const RETRY_AFTER_MS = 500;
/** 窓の同時生成数（ffmpeg を無制限に起動させない） */
const WINDOW_CONCURRENCY = 2;
const WINDOW_TIMEOUT_MS = 30_000;

/** 非負整数クエリ（省略は 0）。不正は 400 */
function intQuery(req: Request, key: string): number {
  const raw = req.query[key];
  if (raw === undefined) return 0;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new HttpError(400, `Invalid ${key}`);
  return Number(raw);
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

/**
 * 区間の詳細調整モーダル用の波形 peaks。音声・動画作品のどちらも受ける。
 * - GET /contents/:id/peaks        … 全体の粗い段の状態（pending なら生成をキック）
 * - GET /contents/:id/peaks/file   … 生成済みバイナリ（不変なので immutable）
 * - GET /contents/:id/peaks/window … 窓の細かい段（ディスクに残さない・同時 2 本）
 */
export function createMediaPeaksRouter(
  db: PrismaClient,
  dataDir: string,
  cache: PeaksCache,
  /** テスト用: 音声ストリーム数の取得（既定は ffprobe） */
  probeAudioCount: (filePath: string) => Promise<number> = countAudioStreams
) {
  const router = Router();
  const windowSem = new ScanSemaphore(WINDOW_CONCURRENCY);

  /** 作品・ファイル・音声ストリームを解決する。音声が無ければ audioCount = 0 */
  async function resolveSource(req: Request) {
    const id = parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid id');
    const fileIndex = intQuery(req, 'fileIndex');
    const audioIndex = intQuery(req, 'audioIndex');
    const [resolved, content] = await Promise.all([
      resolveVideoFile(db, dataDir, id, fileIndex),
      db.content.findFirst({ where: { id, deletedAt: null }, select: { updatedAt: true } })
    ]);
    if (!content) throw new HttpError(404, 'Content not found');
    if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Audio file missing');
    return { id, fileIndex, audioIndex, resolved, updatedAtMs: content.updatedAt.getTime() };
  }

  router.get(
    '/contents/:id/peaks',
    asyncHandler(async (req, res) => {
      const src = await resolveSource(req);
      const name = peaksFileName({
        contentId: src.id,
        fileIndex: src.fileIndex,
        audioIndex: src.audioIndex,
        updatedAtMs: src.updatedAtMs
      });
      // 生成済みなら ffprobe を走らせず即返す（ffprobe は未生成のときだけ）
      if (!(await cache.resolvePath(name))) {
        const audioCount = await probeAudioCount(src.resolved.absolutePath);
        if (src.audioIndex >= audioCount) {
          const body: PeaksResponse = { status: 'unsupported' };
          res.json(body);
          return;
        }
      }
      const result = await cache.request({
        fileName: name,
        args: buildFullPeaksArgs(src.resolved.absolutePath, src.audioIndex),
        durationSec: (src.resolved.durationMs ?? 0) / 1000
      });
      let body: PeaksResponse;
      if (result.status === 'ready') {
        const durationMs = src.resolved.durationMs;
        body = {
          status: 'ready',
          name,
          bucketSec: PEAKS_BUCKET_MICROS / 1_000_000,
          // 実際の区間数はバイナリのヘッダが正。ここは長さからの目安ではなく読み取りで確定させる
          count: await readCount(name, durationMs)
        };
      } else if (result.status === 'failed') {
        body = { status: 'failed' };
      } else {
        body = { status: 'pending', retryAfterMs: RETRY_AFTER_MS };
      }
      res.json(body);
    })
  );

  /** ヘッダの count を読む（読めなければ長さから概算） */
  async function readCount(name: string, durationMs: number | null): Promise<number> {
    const p = await cache.resolvePath(name);
    if (p) {
      const fh = await fs.promises.open(p, 'r').catch(() => null);
      if (fh) {
        try {
          const b = Buffer.alloc(24);
          await fh.read(b, 0, 24, 0);
          return b.readUInt32LE(12);
        } finally {
          await fh.close();
        }
      }
    }
    return Math.ceil(((durationMs ?? 0) * 1000) / PEAKS_BUCKET_MICROS);
  }

  router.get(
    '/contents/:id/peaks/file',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const name = typeof req.query.name === 'string' ? req.query.name : '';
      const owner = contentIdOfPeaksName(name);
      if (owner === null || owner !== id) throw new HttpError(400, 'Invalid name');
      const absolutePath = await cache.resolvePath(name);
      if (!absolutePath) throw new HttpError(404, 'Peaks not found');
      const stat = await fs.promises.stat(absolutePath);
      res.status(200);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(stat.size));
      // 名前に updatedAt が入っているので同名ファイルの中身は不変
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      fs.createReadStream(absolutePath)
        .on('error', () => res.destroy())
        .pipe(res);
    })
  );

  router.get(
    '/contents/:id/peaks/window',
    asyncHandler(async (req, res) => {
      const q = parseWindowQuery(req.query);
      if (!q) throw new HttpError(400, 'Invalid start/end/n');
      const src = await resolveSource(req);
      const audioCount = await probeAudioCount(src.resolved.absolutePath);
      if (src.audioIndex >= audioCount) throw new HttpError(404, 'Audio stream not found');

      // クライアントが切れたら ffmpeg を止める（待ち行列の間に切れた場合も起動しない）
      const ac = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) ac.abort();
      });
      let data: Int8Array;
      try {
        data = await withSem(windowSem, () =>
          runWindowPeaks({
            args: buildWindowPeaksArgs(
              src.resolved.absolutePath,
              src.audioIndex,
              q.startSec,
              q.durationSec
            ),
            totalSamples: Math.max(1, Math.round(q.durationSec * WINDOW_SAMPLE_RATE)),
            n: q.n,
            timeoutMs: WINDOW_TIMEOUT_MS,
            signal: ac.signal
          })
        );
      } catch (err) {
        if (ac.signal.aborted) return;
        logger.error('peaks', 'Failed to generate window peaks', { err });
        throw new HttpError(500, 'Failed to build window peaks');
      }
      const body = encodePeaks({
        bucketMicros: Math.round((q.durationSec * 1_000_000) / q.n),
        durationMs: Math.round(q.durationSec * 1000),
        data
      });
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(body);
    })
  );

  return router;
}
