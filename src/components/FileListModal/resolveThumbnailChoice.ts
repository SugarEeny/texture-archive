import { api } from '../../services/api';
import { captureVideoFrame } from '../../utils/captureVideoFrame';
import { isAudioFile, isImageFile, isPreviewableEntry, isVideoFile } from '../../utils/fileUtils';
import { frameStartMs } from '../../utils/frameStartMs';
import { extractEntryBlob } from '../../utils/zipEntry';
import { pagePreviewUrl } from '../edit-content/ExistingEditSlotContent/variantPageThumbnail';
import { matchesCurrent, type CurrentKey } from './currentMatch';
import type { CurrentThumbnail, ThumbnailChoice } from './pickerTypes';

/** サーバーの rawImageBody の上限。生の画像・エントリはこれを超えるとサムネイルにできない */
export const MAX_RAW_THUMBNAIL_BYTES = 50 * 1024 * 1024;
export const TOO_LARGE_REASON = '大きすぎるためサムネイルにできません（50MB まで）';

/** 選択中のもの（行ではなく「サムネイルにする対象」） */
export type ThumbnailSubject =
  | { kind: 'file'; file: File }
  | {
      kind: 'entry';
      archiveFile: File;
      entryName: string;
      entrySize: number;
      pdfPage?: number;
      /** 展開済みなら再展開しない */
      blob?: Blob;
    }
  | { kind: 'serverPage'; contentId: number; page: number; entryName: string }
  | { kind: 'serverVideo'; contentId: number; fileIndex: number };

/** 動画のキャプチャ・音声のカバー・サーバー動画の現在位置。プレビューが持つ状態を渡す */
export interface ThumbnailContext {
  video?: HTMLVideoElement | null;
  /** サーバー動画の現在位置（秒） */
  currentTimeSec?: number;
  /** サーバー動画の fps（フレーム先頭に ms をそろえるため。不明なら丸めるだけ） */
  fps?: number | null;
  /** 音声のカバー画像の object URL を手放して返す（無ければ null） */
  detachCover?: () => string | null;
}

export type CanPick = { ok: true } | { ok: false; reason: string };

export function canPick(subject: ThumbnailSubject): CanPick {
  switch (subject.kind) {
    case 'file': {
      const { name, size } = subject.file;
      if (isVideoFile(name) || isAudioFile(name)) return { ok: true };
      if (!isImageFile(name)) return { ok: false, reason: 'サムネイルにできない形式です' };
      return size > MAX_RAW_THUMBNAIL_BYTES
        ? { ok: false, reason: TOO_LARGE_REASON }
        : { ok: true };
    }
    case 'entry':
      if (!isPreviewableEntry({ name: subject.entryName, size: 0, pdfPage: subject.pdfPage })) {
        return { ok: false, reason: 'サムネイルにできない形式です' };
      }
      return subject.pdfPage == null && subject.entrySize > MAX_RAW_THUMBNAIL_BYTES
        ? { ok: false, reason: TOO_LARGE_REASON }
        : { ok: true };
    default:
      return { ok: true };
  }
}

/** いま設定されているサムネイルと同じ対象か。動画のフレームは位置が違えば別物なので fileIndex だけ見る */
export function isCurrent(subject: ThumbnailSubject, current?: CurrentThumbnail): boolean {
  return matchesCurrent(keyOfSubject(subject), current);
}

function keyOfSubject(subject: ThumbnailSubject): CurrentKey {
  switch (subject.kind) {
    case 'file':
      return { by: 'file', file: subject.file };
    case 'entry':
      return { by: 'entryName', entryName: subject.entryName, side: 'local' };
    case 'serverPage':
      return { by: 'entryName', entryName: subject.entryName, side: 'server' };
    case 'serverVideo':
      return { by: 'frame', fileIndex: subject.fileIndex };
  }
}

async function fromAudio(detachCover?: () => string | null): Promise<ThumbnailChoice | null> {
  const url = detachCover?.();
  if (!url) return null;
  try {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], 'cover.jpg', { type: blob.type || 'image/jpeg' });
    return { kind: 'file', file, previewUrl: url };
  } catch {
    return null;
  }
}

async function fromEntry(
  subject: Extract<ThumbnailSubject, { kind: 'entry' }>
): Promise<ThumbnailChoice | null> {
  try {
    const blob =
      subject.blob ??
      (await extractEntryBlob(subject.archiveFile, {
        name: subject.entryName,
        size: subject.entrySize,
        pdfPage: subject.pdfPage
      }));
    const file = new File([blob], subject.entryName, { type: blob.type || 'image/jpeg' });
    return {
      kind: 'file',
      file,
      previewUrl: URL.createObjectURL(blob),
      entryName: subject.entryName
    };
  } catch {
    return null;
  }
}

/**
 * 選んだ対象を ThumbnailChoice にする。thumbnailFile は常にサムネ画像本体
 * （元の書庫・動画・音声は入れない）。作れなければ null。
 * file 系の previewUrl は毎回新しい object URL（usePreviewUrls 所有の URL は離脱時に revoke されるので流用しない）
 */
export async function resolveThumbnailChoice(
  subject: ThumbnailSubject,
  ctx: ThumbnailContext = {}
): Promise<ThumbnailChoice | null> {
  if (!canPick(subject).ok) return null;
  switch (subject.kind) {
    case 'file': {
      const { file } = subject;
      if (isAudioFile(file.name)) return fromAudio(ctx.detachCover);
      if (isVideoFile(file.name)) {
        if (!ctx.video) return null;
        const frame = await captureVideoFrame(ctx.video);
        return frame ? { kind: 'file', file: frame.file, previewUrl: frame.url } : null;
      }
      return { kind: 'file', file, previewUrl: URL.createObjectURL(file) };
    }
    case 'entry':
      return fromEntry(subject);
    case 'serverPage':
      return {
        kind: 'serverPage',
        page: subject.page,
        previewUrl: pagePreviewUrl(subject.contentId, subject.page),
        entryName: subject.entryName
      };
    case 'serverVideo': {
      if (ctx.currentTimeSec == null || !Number.isFinite(ctx.currentTimeSec)) return null;
      const ms = frameStartMs(ctx.currentTimeSec, ctx.fps);
      return {
        kind: 'serverFrame',
        fileIndex: subject.fileIndex,
        ms,
        previewUrl: api.getVideoFrameUrl(subject.contentId, subject.fileIndex, ms)
      };
    }
  }
}
