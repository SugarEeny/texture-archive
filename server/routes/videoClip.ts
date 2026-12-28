import { Router } from 'express';
import type { Request } from 'express';
import * as fs from 'fs';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import type { VideoClipResponse } from '../../src/types/video';
import { resolveVideoFile } from '../helpers/video/videoSource';
import { resolveClipWindow, clipFileName } from '../helpers/video/clipWindow';
import {
  buildClipArgs,
  buildClipVideoEncodeArgs,
  clipTargetBitrateKbps
} from '../helpers/video/clipArgs';
import {
  selectEncoder,
  selectSoftwareEncoder,
  videoInputArgs
} from '../helpers/video/encoderStrategy';
import { getCachedEncoderNames } from '../helpers/video/videoCapabilities';
import { parseAudioTrack } from '../helpers/video/videoPlayback';
import type { ByteRange, Fmp4Index } from '../helpers/video/fmp4Index';
import type { VideoClipCache } from '../helpers/video/clipCache';

/** クライアントへの次回ポーリング推奨間隔（ms） */
const RETRY_AFTER_MS = 500;
/** name クエリの許容文字集合。スラッシュ・`..` を弾く（clipFileName 由来のファイル名しか通さない） */
const SAFE_FILE_NAME_RE = /^[A-Za-z0-9_.-]+\.mp4$/;

function fileIndexOf(req: Request): number {
  const n = req.query.fileIndex != null ? parseInt(String(req.query.fileIndex), 10) : 0;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/** ms クエリを厳密パースする（'1abc' のような曖昧な値を拾わない） */
function parseMs(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  return Number(raw);
}

/** part クエリ（`init` か 0 始まりの断片番号）を目次の範囲へ引く。不正なら null */
function pickPartRange(part: unknown, index: Fmp4Index): ByteRange | null {
  if (part === 'init') return index.init;
  if (typeof part !== 'string' || !/^(0|[1-9]\d*)$/.test(part)) return null;
  return index.parts[Number(part)] ?? null;
}

function isSafeClipFileName(name: string): boolean {
  return SAFE_FILE_NAME_RE.test(name) && !name.includes('..');
}

/**
 * A-B 区間リピート用のクリップ（原画質のまま A-B だけを切り出した mp4）配信 API。
 *
 * 窓（実際に切り出す区間）を決めるのはサーバーだけ。フロントは A/B(ms) を送り、
 * 返ってきた `windowStartMs`/`windowEndMs` をそのまま使う（フロント側で量子化を
 * 再現しない）。version も `content.updatedAt` からサーバーが作る。
 */
export function createVideoClipRouter(
  db: PrismaClient,
  dataDir: string,
  clipCache: VideoClipCache
) {
  const router = Router();

  router.get(
    '/contents/:id/video/clip',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid id');
      const fileIndex = fileIndexOf(req);
      const startMs = parseMs(req.query.start);
      const endMs = parseMs(req.query.end);
      if (startMs === null || endMs === null || endMs <= startMs) {
        throw new HttpError(400, 'Invalid start/end (ms)');
      }
      const audioTrackIndex = parseAudioTrack(req.query.a) ?? 0;

      // 独立クエリ（内容の存在確認とバージョン用の updatedAt）は並列取得する
      const [resolved, content] = await Promise.all([
        resolveVideoFile(db, dataDir, id, fileIndex),
        db.content.findFirst({ where: { id, deletedAt: null }, select: { updatedAt: true } })
      ]);
      if (!content) throw new HttpError(404, 'Content not found');
      // video/file・video/playback と同じ「物理ファイルが無ければ 404」の作法
      if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Video file missing');

      const durationMs = resolved.durationMs ?? 0;
      const window = resolveClipWindow(startMs, endMs, durationMs, resolved.frameRate);
      if (!window) {
        res.json({ status: 'unsupported' });
        return;
      }

      const version = String(content.updatedAt.getTime());
      const fileName = clipFileName({
        contentId: id,
        fileIndex,
        window,
        audioTrackIndex,
        version
      });

      const encoderNames = getCachedEncoderNames();
      const encoder = selectEncoder('h264', encoderNames) ?? 'libx264';
      // GPU の生成が落ちたときに CPU でやり直す（CPU で作るなら要らない）
      const software = selectSoftwareEncoder('h264', encoderNames);
      const targetKbps = clipTargetBitrateKbps(resolved.fileSizeBytes, resolved.durationMs);
      const argsFor = (enc: string) => (tmpOutPath: string) =>
        buildClipArgs({
          inputPath: resolved.absolutePath,
          window,
          audioTrackIndex,
          videoInputArgs: videoInputArgs(enc),
          videoEncodeArgs: buildClipVideoEncodeArgs(enc, resolved.frameRate, targetKbps),
          outPath: tmpOutPath
        });
      const result = await clipCache.request({
        fileName,
        buildArgs: argsFor(encoder),
        ...(software && software !== encoder ? { fallbackBuildArgs: argsFor(software) } : {}),
        windowSec: window.endSec - window.startSec
      });

      const startMsOut = Math.round(window.startSec * 1000);
      const endMsOut = Math.round(window.endSec * 1000);
      const index = result.status === 'ready' ? await clipCache.readClipIndex(fileName) : null;
      if (index && index.mime) {
        const body: VideoClipResponse = {
          status: 'ready',
          fileName: result.fileName,
          startMs: startMsOut,
          endMs: endMsOut,
          periodSec: index.periodSec,
          mime: `video/mp4; codecs="${index.mime}"`,
          // offset / size は配信側の内部情報。startSec だけ返す
          parts: index.parts.map((p) => ({ startSec: p.startSec }))
        };
        res.json(body);
        return;
      }
      const body: VideoClipResponse = {
        // 目次が読めなかった（消えた直後など）ときは未生成扱いで次のポーリングへ
        status: result.status === 'ready' ? 'pending' : result.status,
        fileName: result.fileName,
        startMs: startMsOut,
        endMs: endMsOut,
        ...(result.status !== 'failed' ? { retryAfterMs: RETRY_AFTER_MS } : {})
      };
      res.json(body);
    })
  );

  router.get(
    '/contents/:id/video/clip/file',
    asyncHandler(async (req, res) => {
      const name = typeof req.query.name === 'string' ? req.query.name : '';
      if (!isSafeClipFileName(name)) throw new HttpError(400, 'Invalid name');
      const absolutePath = await clipCache.resolvePath(name);
      if (!absolutePath) throw new HttpError(404, 'Clip not found');
      // キーに version（content.updatedAt 由来）と形式の印が入っているため同名ファイルの中身は不変
      const part = req.query.part;
      const index = await clipCache.readClipIndex(name);
      if (!index) throw new HttpError(404, 'Clip not found');
      const range = pickPartRange(part, index);
      if (!range) throw new HttpError(400, 'Invalid part');
      res.status(200);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(range.size));
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      fs.createReadStream(absolutePath, { start: range.offset, end: range.offset + range.size - 1 })
        .on('error', () => res.destroy())
        .pipe(res);
    })
  );

  return router;
}
