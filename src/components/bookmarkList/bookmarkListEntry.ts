/**
 * 責務: ブックマークリストの詳細 DTO から、一覧の行・詳細ペインの素材を組む純粋関数と、
 *       種類別の件数・絞り込み・区間の合計時間。
 * 利用元: BookmarkListRow / BookmarkListDetail / BookmarkListHeader / BookmarkListPage
 * 依存: BookmarkListDetail（types/bookmarkList）/ api の URL ビルダー / formatTimePrecise
 * 注意: 種類は作品形式（contents[].type）から決める。作品が見えない項目（欠番）は
 *       kind と files[] の形から推定する（推定は件数チップのためだけ。行は欠番として描く）。
 */
import { api } from '../../services/api';
import { formatTimePrecise } from '../../utils/formatTime';
import { audioTrackTitle } from '../../utils/audioTrackLabel';
import { buildViewerUrl } from '../../utils/viewerUrl';
import {
  isAudioContentType,
  isImageContentType,
  isVideoContentType
} from '../../utils/contentTypeGroups';
import type {
  BookmarkListDetail,
  BookmarkListFileDto,
  BookmarkListItemDto,
  BookmarkListItemUnavailable
} from '../../types/bookmarkList';

export type BookmarkListKind = 'video' | 'audio' | 'image' | 'document';
export type BookmarkListKindFilter = 'all' | BookmarkListKind;
/** 行の印: 点 / 区間 / 曲（ファイル単体）/ ページ */
export type BookmarkListMarker = 'point' | 'range' | 'track' | 'page';

export const KIND_LABEL: Record<BookmarkListKind, string> = {
  video: '動画',
  audio: '音声',
  image: '画像',
  document: '小説'
};

export interface BookmarkListEntry {
  /** bookmarkId（並べ替え・外すのキー） */
  id: number;
  item: BookmarkListItemDto;
  kind: BookmarkListKind;
  marker: BookmarkListMarker;
  /** 作品名。欠番は理由の文言 */
  title: string;
  /** 音声・動画のトラック名（詳細に出す）。無ければ null */
  trackTitle: string | null;
  /** 行の位置の文字列（12:34.56 / 1:02:03.45–1:04:10.20 / p.23 / 章名）。曲単体は '' */
  position: string;
  /** 区間の長さ（区間・曲単体のみ）。それ以外は null */
  lengthMs: number | null;
  /** lengthMs の文字列（2:06.75） */
  lengthLabel: string | null;
  comment: string | null;
  excerpt: string | null;
  chapterTitle: string | null;
  /** 欠番は null（作品の絵が無い） */
  thumbUrl: string | null;
  /** ビューアーの該当位置。欠番は null */
  gotoUrl: string | null;
  unavailable: BookmarkListItemUnavailable;
  /** 曲単体のファイル長（合計時間に足す）。それ以外は 0 */
  durationMs: number;
}

const UNAVAILABLE_TITLE = {
  deleted: '作品が削除されました',
  hidden: '表示できない作品です'
} as const;

const precise = (ms: number) => formatTimePrecise(ms / 1000);
const fileKey = (contentId: number, fileIndex: number) => `${contentId}:${fileIndex}`;
const isWhole = (item: Pick<BookmarkListItemDto, 'kind'>) => item.kind === 'file';

export function kindOfType(type: string): BookmarkListKind {
  if (isVideoContentType(type)) return 'video';
  if (isAudioContentType(type)) return 'audio';
  if (isImageContentType(type)) return 'image';
  return 'document';
}

/** 作品が見えない項目の種類を、項目とファイル情報の形から推定する */
function guessKind(
  item: BookmarkListItemDto,
  file: BookmarkListFileDto | undefined
): BookmarkListKind {
  if (isWhole(item)) return 'audio';
  if (file) return file.trackTitle || file.trackArtist ? 'audio' : 'video';
  if (item.positionEnd != null) return 'video';
  if (item.filePath || item.fileName) return 'image';
  return 'document';
}

function markerOf(item: BookmarkListItemDto, kind: BookmarkListKind): BookmarkListMarker {
  if (isWhole(item)) return 'track';
  if (kind === 'image') return 'page';
  return item.positionEnd != null ? 'range' : 'point';
}

/** 小説の位置に添える抜粋の先頭の文字数 */
const EXCERPT_HEAD_LEN = 8;

/** 小説の位置: 「章名 ‘抜粋の先頭…’」（どちらかが無ければある方だけ） */
function documentPosition(item: BookmarkPositionSource): string {
  const chars = item.excerpt ? [...item.excerpt] : [];
  const head =
    chars.length > EXCERPT_HEAD_LEN
      ? `${chars.slice(0, EXCERPT_HEAD_LEN).join('')}…`
      : chars.join('');
  return [item.chapterTitle, head && `‘${head}’`].filter(Boolean).join(' ');
}

/** 位置の表示に要る項目の部分（確認モーダル・タスク詳細の BookmarkCarryItem も満たす）。小説の抜粋・章名は無くてよい */
export type BookmarkPositionSource = Pick<
  BookmarkListItemDto,
  'kind' | 'positionStart' | 'positionEnd'
> &
  Partial<Pick<BookmarkListItemDto, 'excerpt' | 'chapterTitle'>>;

/** サムネ URL に要る項目の部分 */
export type BookmarkThumbSource = Pick<
  BookmarkListItemDto,
  'contentId' | 'kind' | 'fileIndex' | 'positionStart'
>;

/** 行の位置の文字列。kind（作品形式の種類）は項目に無いので呼び出し側が渡す */
export function positionOf(item: BookmarkPositionSource, kind: BookmarkListKind): string {
  if (isWhole(item)) return '';
  if (kind === 'image') return `p.${item.positionStart}`;
  if (kind === 'document') return documentPosition(item);
  return item.positionEnd != null
    ? `${precise(item.positionStart)}–${precise(item.positionEnd)}`
    : precise(item.positionStart);
}

function gotoUrlOf(item: BookmarkListItemDto, kind: BookmarkListKind): string {
  const id = item.contentId;
  if (kind === 'image') return buildViewerUrl(id, { page: item.positionStart });
  if (kind === 'document') return buildViewerUrl(id, { pos: item.positionStart });
  if (isWhole(item)) return buildViewerUrl(id, { file: item.fileIndex, restart: true });
  return buildViewerUrl(id, { file: item.fileIndex, t: item.positionStart, seek: true });
}

/** サムネ URL。画像 = そのページ / 動画 = その時刻のフレーム / それ以外 = 作品の絵（workThumb） */
export function thumbUrlOf(
  item: BookmarkThumbSource,
  kind: BookmarkListKind,
  workThumb: string | null | undefined
): string | null {
  if (kind === 'image') return api.getContentPageUrl(item.contentId, item.positionStart, 'thumb');
  if (kind === 'video' && !isWhole(item)) {
    return api.getVideoFrameUrl(item.contentId, item.fileIndex, item.positionStart);
  }
  return workThumb ?? null;
}

function lengthOf(
  item: BookmarkListItemDto,
  marker: BookmarkListMarker,
  file: BookmarkListFileDto | undefined
): number | null {
  if (marker === 'range' && item.positionEnd != null) {
    return Math.max(0, item.positionEnd - item.positionStart);
  }
  if (marker === 'track') return file?.durationMs ?? null;
  return null;
}

/** 長さの文字列。小説の範囲は文字オフセットなので「1,240 字」（時間には数えない） */
function lengthLabelOf(
  item: BookmarkListItemDto,
  kind: BookmarkListKind,
  lengthMs: number | null
): string | null {
  if (kind === 'document') {
    if (item.positionEnd == null) return null;
    return `${Math.max(0, item.positionEnd - item.positionStart).toLocaleString('ja-JP')} 字`;
  }
  return lengthMs != null ? precise(lengthMs) : null;
}

/** 詳細 DTO から行の素材を作る。並びは items の順（= position 昇順）のまま */
export function buildBookmarkListEntries(detail: BookmarkListDetail): BookmarkListEntry[] {
  const contents = new Map(detail.contents.map((c) => [c.id, c]));
  const files = new Map(detail.files.map((f) => [fileKey(f.contentId, f.fileIndex), f]));
  return detail.items.map((item) => {
    const file = files.get(fileKey(item.contentId, item.fileIndex));
    const content = contents.get(item.contentId);
    const unavailable = item.unavailable ?? (content ? null : 'hidden');
    const kind = content ? kindOfType(content.type) : guessKind(item, file);
    const marker = markerOf(item, kind);
    const lengthMs = kind === 'document' ? null : lengthOf(item, marker, file);
    return {
      id: item.bookmarkId,
      item,
      kind,
      marker,
      title: unavailable ? UNAVAILABLE_TITLE[unavailable] : (content?.title ?? ''),
      trackTitle:
        file && (kind === 'audio' || kind === 'video')
          ? audioTrackTitle({ ...file, fileIndex: item.fileIndex })
          : null,
      position: positionOf(item, kind),
      lengthMs,
      lengthLabel: lengthLabelOf(item, kind, lengthMs),
      comment: item.comment,
      excerpt: item.excerpt,
      chapterTitle: item.chapterTitle,
      thumbUrl: unavailable ? null : thumbUrlOf(item, kind, content?.thumbnailUrl),
      gotoUrl: unavailable ? null : gotoUrlOf(item, kind),
      unavailable,
      durationMs: marker === 'track' ? (file?.durationMs ?? 0) : 0
    };
  });
}

export type KindCounts = Record<BookmarkListKindFilter, number>;

/** チップの件数。all = 全件（欠番も数える） */
export function countByKind(entries: readonly BookmarkListEntry[]): KindCounts {
  const counts: KindCounts = { all: entries.length, video: 0, audio: 0, image: 0, document: 0 };
  for (const e of entries) counts[e.kind] += 1;
  return counts;
}

/** all は同じ配列をそのまま返す（参照を保つ） */
export function filterByKind(
  entries: BookmarkListEntry[],
  filter: BookmarkListKindFilter
): BookmarkListEntry[] {
  return filter === 'all' ? entries : entries.filter((e) => e.kind === filter);
}

/** 区間の長さ + 曲単体のファイル長の合計（ms）。点・ページ・小説・欠番は 0 */
export function totalDurationMs(entries: readonly BookmarkListEntry[]): number {
  let total = 0;
  for (const e of entries) {
    if (e.unavailable) continue;
    if (e.marker === 'range') total += e.lengthMs ?? 0;
    else if (e.marker === 'track') total += e.durationMs;
  }
  return total;
}
