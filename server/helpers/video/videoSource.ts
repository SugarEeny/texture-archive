import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { HttpError } from '../HttpError';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import { ffmpeg } from './ffmpegConfig';
import { parseFrameRate } from './frameRate';
import { collectAudioTracks, defaultAudioTrackIndex, type VideoAudioTrack } from './audioTracks';

export interface VideoSourceInfo {
  container: string;
  videoCodec: string;
  /** 既定トラック（defaultAudioTrackIndex）の codec_name（小文字）。音声なしは null */
  audioCodec: string | null;
  height: number | null;
  durationMs: number | null;
  fps: number | null;
  audioTracks: VideoAudioTrack[];
}

export interface ResolvedVideoFile {
  absolutePath: string;
  fileName: string;
  durationMs: number | null;
  frameRate: number | null;
  /** 実ファイルのバイト数。durationMs と組で平均ビットレートを出す（区間クリップの画質決定） */
  fileSizeBytes: number | null;
}

const MIME_BY_CONTAINER: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv'
};

/** ファイル名の拡張子からコンテナ種別（小文字・ドット無し）を返す純粋関数 */
export function detectContainer(fileName: string): string {
  return path.extname(fileName).replace(/^\./, '').toLowerCase();
}

/** ファイル名から Content-Type を返す純粋関数（未知は octet-stream） */
export function videoMimeType(fileName: string): string {
  return MIME_BY_CONTAINER[detectContainer(fileName)] ?? 'application/octet-stream';
}

/**
 * contentId/fileIndex から動画ファイルの絶対パスとメタを解決する。
 * ゴミ箱行き（deletedAt != null）は「無い」扱いで 404 にする（detail/page/progress と同じ規則。
 * 削除した作品がミニプレイヤーやビューアーで鳴り続けないようにするため）。
 */
export async function resolveVideoFile(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  fileIndex = 0
): Promise<ResolvedVideoFile> {
  // content と contentFile は独立キーで引けるため並列取得（エラー優先順位は content → file を維持）
  const [content, file] = await Promise.all([
    // deletedAt を条件に含めるため findUnique ではなく findFirst
    db.content.findFirst({ where: { id: contentId, deletedAt: null } }),
    db.contentFile.findUnique({
      where: { contentId_fileIndex: { contentId, fileIndex } }
    })
  ]);
  if (!content?.path) throw new HttpError(404, 'Content not found');
  if (!file?.fileName) throw new HttpError(404, 'Video file not found');
  return {
    absolutePath: path.join(toAbsoluteContentPath(dataDir, content.path), file.fileName),
    fileName: file.fileName,
    durationMs: file.length,
    frameRate: file.frameRate,
    // Prisma の BigInt? はそのままでは算術に使えないため number へ落とす
    fileSizeBytes: file.fileSize == null ? null : Number(file.fileSize)
  };
}

/** ffprobe で動画ソースの主要メタデータを取得する。失敗時は null */
export function probeVideoSource(filePath: string): Promise<VideoSourceInfo | null> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, meta) => {
      if (err || !meta) return resolve(null);
      const v = meta.streams?.find((s) => s.codec_type === 'video');
      const audioTracks = collectAudioTracks(meta.streams);
      // audioCodec は「最初に見つかった音声」ではなく既定トラックの codec にする
      // （複数音声が別コーデックのケースで、実際に鳴る/選ばれるトラックと一致させるため）
      const defaultIndex = defaultAudioTrackIndex(audioTracks);
      const defaultTrack = defaultIndex !== null ? audioTracks[defaultIndex] : undefined;
      const durationSec = meta.format?.duration;
      resolve({
        container: detectContainer(filePath),
        videoCodec: (v?.codec_name ?? '').toLowerCase(),
        audioCodec: defaultTrack?.codec ?? null,
        height: v?.height ?? null,
        durationMs: durationSec ? Math.round(Number(durationSec) * 1000) : null,
        fps: parseFrameRate(v?.r_frame_rate),
        audioTracks
      });
    });
  });
}
