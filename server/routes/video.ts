import { Router } from 'express';
import type { Request } from 'express';
import * as fs from 'fs';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { streamFile } from '../helpers/streamFile';
import { touchAccessedAt } from '../helpers/touchAccessedAt';
import { resolveVideoFile, probeVideoSource, videoMimeType } from '../helpers/video/videoSource';
import { decidePlayback, type OutputCodec } from '../helpers/video/decidePlayback';
import {
  getCachedVideoCapabilities,
  getCachedEncoderNames
} from '../helpers/video/videoCapabilities';
import {
  parseQuality,
  parseClientCodecs,
  parseAudioTrack,
  availableQualities,
  effectiveQuality
} from '../helpers/video/videoPlayback';
import { resolveAudioTrack, defaultAudioTrackIndex } from '../helpers/video/audioTracks';
import {
  buildMasterPlaylist,
  buildMediaPlaylist,
  hlsCodecsAttribute
} from '../helpers/video/hlsPlaylist';
import {
  selectEncoder,
  selectSoftwareEncoder,
  buildVideoEncodeArgs,
  videoInputArgs
} from '../helpers/video/encoderStrategy';
import { SEGMENT_SECONDS } from '../helpers/video/transcodeArgs';
import type { TranscodeSessionManager, TranscodePlan } from '../helpers/video/transcodeSession';
import { readAppSettings } from '../helpers/appSettings';
import { resolveFrameThumbnail } from '../helpers/video/frameThumbnail';
import { requireUserId } from '../helpers/requestUser';

const M3U8 = 'application/vnd.apple.mpegurl';

function fileIndexOf(req: Request): number {
  const n = req.query.fileIndex != null ? parseInt(String(req.query.fileIndex), 10) : 0;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

function parseCodec(raw: unknown): OutputCodec {
  return raw === 'hevc' || raw === 'av1' ? raw : 'h264';
}

function parseHeight(raw: unknown): number | null {
  const n = parseInt(String(raw), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function bandwidthFor(height: number | null): number {
  if (!height) return 6_000_000;
  if (height >= 1080) return 5_000_000;
  if (height >= 720) return 3_000_000;
  if (height >= 480) return 1_500_000;
  return 800_000;
}

/**
 * transcoder は呼び出し側から受け取る。ストレージ管理の孤立判定が
 * 「今アクティブなセッション dir」を知る必要があり、同じインスタンスを共有するため。
 */
export function createVideoRouter(
  db: PrismaClient,
  dataDir: string,
  transcoder: TranscodeSessionManager
) {
  const router = Router();

  // HLS リクエスト共通: ファイル解決・コーデック/高さ・セッションキー・エンコード計画
  async function hlsContext(req: Request) {
    const id = parseInt(req.params.id as string, 10);
    const fileIndex = fileIndexOf(req);
    const codec = parseCodec(req.query.codec);
    const height = parseHeight(req.query.h);
    // hlsContext はセグメント 1 本ごとに呼ばれるので ffprobe を挟まない。トラック一覧との
    // 突合はできないため、/playback が解決済みの index を必ず URL に載せる前提で、要求値を
    // そのまま -map 0:a:N? へ渡す（buildHlsArgs が ? 付きで map するので、範囲外でも
    // ffmpeg は落ちず映像のみになる）。
    const a = parseAudioTrack(req.query.a) ?? 0;
    const v = typeof req.query.v === 'string' ? req.query.v : undefined;
    const resolved = await resolveVideoFile(db, dataDir, id, fileIndex);
    if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Video file missing');
    const encoderNames = getCachedEncoderNames();
    const encoder = selectEncoder(codec, encoderNames) ?? 'libx264';
    // GPU の変換が落ちたときに CPU でやり直す引数（CPU で変換するなら要らない）
    const software = selectSoftwareEncoder(codec, encoderNames);
    const plan: TranscodePlan = {
      inputPath: resolved.absolutePath,
      videoInputArgs: videoInputArgs(encoder),
      videoEncodeArgs: buildVideoEncodeArgs(encoder, height),
      audioTrackIndex: a,
      ...(software && software !== encoder
        ? {
            fallback: {
              videoInputArgs: [],
              videoEncodeArgs: buildVideoEncodeArgs(software, height)
            }
          }
        : {})
    };
    const vSuffix = v ? `&v=${encodeURIComponent(v)}` : '';
    // クエリキーで来た場合は子 URI（media.m3u8 / init.mp4 / segment.m4s）にも引き継ぐ。
    // ここは query を明示的に組み立てているため、足さないとキーが落ちて途中から 401 になり、
    // Safari のネイティブ HLS のようにヘッダーを付けられないクライアントで再生が止まる。
    // ヘッダー認証・Cookie では足さない（付けられるクライアントに露出を増やす理由が無い）
    const apiKey = typeof req.query.api_key === 'string' ? req.query.api_key : undefined;
    const keySuffix =
      req.apiKey?.via === 'query' && apiKey ? `&api_key=${encodeURIComponent(apiKey)}` : '';
    const query = `fileIndex=${fileIndex}&codec=${codec}&h=${height ?? 'src'}&a=${a}${vSuffix}${keySuffix}`;
    return {
      codec,
      height,
      resolved,
      plan,
      key: `${id}:${fileIndex}:${codec}:${height ?? 'src'}:a${a}${v ? `:${v}` : ''}`,
      query
    };
  }

  router.get(
    '/contents/:id/video/playback',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const fileIndex = fileIndexOf(req);
      const resolved = await resolveVideoFile(db, dataDir, id, fileIndex);
      if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Video file missing');
      // probe と設定読み込みは相互依存なしのため並列実行
      const [info, appSettings] = await Promise.all([
        probeVideoSource(resolved.absolutePath),
        readAppSettings(dataDir)
      ]);
      if (!info) throw new HttpError(422, 'Failed to probe video');

      // 一覧に無い画質（ソース高さ以上）は original へ丸める（端末の既定画質がそのまま来るため）
      const requestedQuality = effectiveQuality(parseQuality(req.query.q), info.height);
      const requestedAudio = parseAudioTrack(req.query.a);
      // 範囲外要求も既定へ丸めた「実際に採用する」値にしてから decidePlayback に渡す。
      // そうしないと範囲外要求が「既定と一致しない要求」として誤って HLS へ落ちてしまう。
      const audioTrack = resolveAudioTrack(info.audioTracks, requestedAudio);
      const decision = decidePlayback({
        sourceContainer: info.container,
        sourceVideoCodec: info.videoCodec,
        sourceAudioCodec: info.audioCodec,
        sourceHeight: info.height,
        requestedQuality,
        clientCodecs: parseClientCodecs(req.query as Record<string, unknown>),
        serverCodecs: getCachedVideoCapabilities().codecs,
        preferredCodec: appSettings.video.preferredCodec,
        audioTrackCount: info.audioTracks.length,
        defaultAudioTrack: defaultAudioTrackIndex(info.audioTracks),
        requestedAudioTrack: audioTrack
      });

      const base = `/api/contents/${id}/video`;
      const v = typeof req.query.v === 'string' ? req.query.v : undefined;
      const vSuffix = v ? `&v=${encodeURIComponent(v)}` : '';
      // HLS 側は hlsContext が ffprobe を呼ばず「既定が何番か」を知らないため、
      // 既定トラックでも常に解決済みの index を明示する（省略すると default が
      // 1 番以降のファイルで -map 0:a:0? に落ちてしまい音がズレる）
      const url =
        decision.mode === 'direct'
          ? `${base}/file?fileIndex=${fileIndex}${vSuffix}`
          : `${base}/hls/master.m3u8?fileIndex=${fileIndex}&codec=${decision.codec}&h=${decision.height ?? 'src'}&a=${audioTrack ?? 0}${vSuffix}`;

      res.json({
        mode: decision.mode,
        url,
        codec: decision.mode === 'hls' ? decision.codec : null,
        height: decision.mode === 'hls' ? decision.height : info.height,
        durationMs: resolved.durationMs ?? info.durationMs,
        fps: resolved.frameRate ?? info.fps,
        qualities: availableQualities(info.height),
        audioTracks: info.audioTracks,
        audioTrack
      });
    })
  );

  router.get(
    '/contents/:id/video/file',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const resolved = await resolveVideoFile(db, dataDir, id, fileIndexOf(req));
      if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Video file missing');
      streamFile(req, res, resolved.absolutePath, videoMimeType(resolved.fileName));
    })
  );

  router.get(
    '/contents/:id/video/hls/master.m3u8',
    asyncHandler(async (req, res) => {
      const { codec, height, query } = await hlsContext(req);
      const pl = buildMasterPlaylist({
        mediaUri: `media.m3u8?${query}`,
        bandwidth: bandwidthFor(height),
        codecs: hlsCodecsAttribute(codec),
        width: height ? Math.round((height * 16) / 9) : undefined,
        height: height ?? undefined
      });
      res.setHeader('Content-Type', M3U8);
      res.send(pl);
    })
  );

  router.get(
    '/contents/:id/video/hls/media.m3u8',
    asyncHandler(async (req, res) => {
      const { resolved, query } = await hlsContext(req);
      const durationMs = resolved.durationMs ?? 0;
      if (!durationMs) throw new HttpError(422, 'Unknown duration');
      const pl = buildMediaPlaylist({
        durationMs,
        segmentSeconds: SEGMENT_SECONDS,
        initUri: `init.mp4?${query}`,
        segmentUri: (i) => `segment.m4s?${query}&seg=${i}`
      });
      res.setHeader('Content-Type', M3U8);
      res.send(pl);
    })
  );

  router.get(
    '/contents/:id/video/hls/init.mp4',
    asyncHandler(async (req, res) => {
      const { key, plan } = await hlsContext(req);
      res.setHeader('Content-Type', 'video/mp4');
      res.send(await transcoder.getInit(key, plan));
    })
  );

  router.get(
    '/contents/:id/video/hls/segment.m4s',
    asyncHandler(async (req, res) => {
      const seg = parseInt(String(req.query.seg), 10);
      if (!Number.isInteger(seg) || seg < 0) throw new HttpError(400, 'Bad segment index');
      const { key, plan } = await hlsContext(req);
      // 画質を切り替えるとプレイヤーは古い要求を捨てる。捨てられた要求に待ち直し（作り直し）をさせない
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) abort.abort();
      });
      res.setHeader('Content-Type', 'video/iso.segment');
      res.send(await transcoder.getSegment(key, seg, plan, abort.signal));
    })
  );

  router.get(
    '/contents/:id/video/frame',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const t = parseInt(String(req.query.t), 10);
      if (!Number.isInteger(t) || t < 0) throw new HttpError(400, 'Invalid t (ms)');
      const version = typeof req.query.v === 'string' ? req.query.v : undefined;
      const cachePath = await resolveFrameThumbnail(db, dataDir, id, fileIndexOf(req), t, version);
      const data = await fs.promises.readFile(cachePath);
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(data);
    })
  );

  // 再生位置（ミリ秒）の取得・保存。画像の page-anchor とは別系統。
  router.get(
    '/contents/:id/video/progress',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const userId = requireUserId(req);
      const p = await db.contentProgress.findUnique({
        where: {
          userId_contentId_fileIndex: { userId, contentId: id, fileIndex: fileIndexOf(req) }
        }
      });
      res.json(
        p ? { position: p.position, isFinished: p.isFinished } : { position: 0, isFinished: false }
      );
    })
  );

  router.put(
    '/contents/:id/video/progress',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const userId = requireUserId(req);
      const { position, isFinished } = req.body ?? {};
      if (typeof position !== 'number' || !Number.isInteger(position) || position < 0)
        throw new HttpError(400, 'Invalid position');
      const fileIndex = Number.isInteger(req.body?.fileIndex) ? req.body.fileIndex : 0;

      // ファイルアンカー: ContentFile.fileName をリマップ突合キーとして保存
      const cf = await db.contentFile.findFirst({ where: { contentId: id, fileIndex } });
      const filePath = cf?.fileName ?? null;

      // 進捗保存と accessedAt の更新は相互依存なしのため並列実行（画像系の progress.ts と同じ扱い）
      const [p] = await Promise.all([
        db.contentProgress.upsert({
          where: { userId_contentId_fileIndex: { userId, contentId: id, fileIndex } },
          create: {
            userId,
            contentId: id,
            fileIndex,
            position,
            isFinished: isFinished ?? false,
            filePath
          },
          update: { position, filePath, ...(isFinished !== undefined ? { isFinished } : {}) }
        }),
        touchAccessedAt(db, id)
      ]);
      res.json({ position: p.position, isFinished: p.isFinished });
    })
  );

  return router;
}
