import { api } from '../../../services/api';
import { formatTime, formatTimePrecise } from '../../../utils/formatTime';
import { audioTrackTitle } from '../../../utils/audioTrackLabel';
import type { ContentDetailBookmark, ContentDetailFile } from '../../../types/ui';
import type { PageAnnotationMap } from '../../../hooks/viewer/usePageAnnotations';
import type { MomentAnnotationMap } from '../../../hooks/viewer/useVideoMomentAnnotations';

/** しおり + 注釈を、画像 / 動画に依らず一覧・詳細で同じように描けるようにした 1 件分。 */
export interface BookmarkEntry {
  id: number;
  /** 元のしおり（編集・削除へそのまま渡す） */
  bookmark: ContentDetailBookmark;
  kind: 'image' | 'video' | 'audio';
  /** 行の見出し（p.42 / 3:15 / 3:15 – 4:02） */
  label: string;
  /** 詳細ペインの見出し。動画・音声は 1/100 秒まで（3:15.25 / 3:15.25 – 4:02.81）、画像は label と同じ */
  detailLabel: string;
  /** 移動ボタンの文言（このページへ移動 / 3:15 へ移動） */
  gotoLabel: string;
  thumbUrl: string;
  isRange: boolean;
  /** 音声の曲（ファイル）単体のしおり。時刻を持たない（画像・動画は常に false） */
  isWholeTrack: boolean;
  /** 画像 = ページ番号 / 動画 = 開始 ms */
  position: number;
  /** 動画の範囲の終了 ms（点・画像は null） */
  positionEnd: number | null;
  score: number | null;
  tags: { id: number; title: string }[];
  comment: string | null;
  hasAnnotation: boolean;
  /** 音声だけ。しおりが属するトラックの名前と長さ（画像・動画は付けない） */
  track?: { title: string; durationMs: number | null };
}

const NO_TAGS: { id: number; title: string }[] = [];

function annotationFields(
  a: { score: number | null; tags: { id: number; title: string }[] } | undefined
) {
  const score = a?.score ?? null;
  const tags = a?.tags ?? NO_TAGS;
  return { score, tags, hasAnnotation: score != null || tags.length > 0 };
}

const precise = (ms: number) => formatTimePrecise(ms / 1000);

/** 詳細ペインの見出し（点 = 開始だけ / 範囲 = 開始 – 終了）を 1/100 秒まで */
const preciseLabel = (b: ContentDetailBookmark) =>
  b.positionEnd != null
    ? `${precise(b.positionStart)} – ${precise(b.positionEnd)}`
    : precise(b.positionStart);

const byPositionThenId = (a: ContentDetailBookmark, b: ContentDetailBookmark) =>
  a.positionStart - b.positionStart || a.id - b.id;

/** 画像: ページ昇順・同ページは id 順（サーバーは createdAt desc で返すのでここで並べ直す）。 */
export function buildImageBookmarkEntries(
  contentId: number,
  bookmarks: readonly ContentDetailBookmark[],
  annotations: PageAnnotationMap
): BookmarkEntry[] {
  return [...bookmarks].sort(byPositionThenId).map((b) => ({
    id: b.id,
    bookmark: b,
    kind: 'image',
    label: `p.${b.positionStart}`,
    detailLabel: `p.${b.positionStart}`,
    gotoLabel: 'このページへ移動',
    thumbUrl: api.getContentPageUrl(contentId, b.positionStart, 'thumb'),
    isRange: false,
    isWholeTrack: false,
    position: b.positionStart,
    positionEnd: null,
    comment: b.comment,
    ...annotationFields(annotations.get(b.positionStart))
  }));
}

/** 動画: 時刻昇順・同時刻は id 順。注釈は `${fileIndex}:${positionStart}` キー。 */
export function buildVideoBookmarkEntries(
  contentId: number,
  bookmarks: readonly ContentDetailBookmark[],
  annotations: MomentAnnotationMap
): BookmarkEntry[] {
  return [...bookmarks].sort(byPositionThenId).map((b) => {
    const start = formatTime(b.positionStart / 1000);
    const isRange = b.positionEnd != null;
    return {
      id: b.id,
      bookmark: b,
      kind: 'video',
      label: isRange ? `${start} – ${formatTime(b.positionEnd! / 1000)}` : start,
      detailLabel: preciseLabel(b),
      gotoLabel: `${start} へ移動`,
      thumbUrl: api.getVideoFrameUrl(contentId, b.fileIndex, b.positionStart),
      isRange,
      isWholeTrack: false,
      position: b.positionStart,
      positionEnd: b.positionEnd,
      comment: b.comment,
      ...annotationFields(annotations.get(`${b.fileIndex}:${b.positionStart}`))
    };
  });
}

export interface AudioBookmarkEntryInput {
  /** 全 fileIndex のしおり（音声はトラックを跨いで一覧する） */
  bookmarks: readonly ContentDetailBookmark[];
  annotations: MomentAnnotationMap;
  /** fileIndex → ファイル */
  files: ReadonlyMap<number, ContentDetailFile>;
  /** 作品サムネ。音声は行ごとの絵が無いので共通で使う（省略時は ''） */
  thumbUrl?: string;
}

const isWholeTrack = (b: ContentDetailBookmark) => b.kind === 'file';

/** トラック → 曲単体を先頭 → 時刻 → id。曲単体は時刻を持たないので位置の比較に混ぜない */
const byTrackThenPosition = (a: ContentDetailBookmark, b: ContentDetailBookmark) =>
  a.fileIndex - b.fileIndex ||
  Number(isWholeTrack(b)) - Number(isWholeTrack(a)) ||
  byPositionThenId(a, b);

function audioTrackOf(file: ContentDetailFile | undefined, fileIndex: number) {
  return {
    title: audioTrackTitle({
      trackTitle: file?.trackTitle,
      trackArtist: file?.trackArtist,
      originalName: file?.originalName,
      fileName: file?.fileName ?? null,
      fileIndex
    }),
    durationMs: file?.length ?? null
  };
}

/**
 * 音声: トラック（fileIndex）昇順 → 曲単体 → 時刻昇順 → id 順。
 * 注釈キーは点・範囲が `${fileIndex}:${positionStart}`、曲単体が `${fileIndex}:file`。
 */
export function buildAudioBookmarkEntries(input: AudioBookmarkEntryInput): BookmarkEntry[] {
  const { bookmarks, annotations, files, thumbUrl = '' } = input;
  return [...bookmarks].sort(byTrackThenPosition).map((b) => {
    const whole = isWholeTrack(b);
    const start = formatTime(b.positionStart / 1000);
    const isRange = !whole && b.positionEnd != null;
    // 曲単体の見出しは UI ではアイコンに置き換わる。読み上げ用の文言を持たせる
    const label = whole
      ? '曲全体'
      : isRange
        ? `${start} – ${formatTime(b.positionEnd! / 1000)}`
        : start;
    const annotationKey = whole ? `${b.fileIndex}:file` : `${b.fileIndex}:${b.positionStart}`;
    return {
      id: b.id,
      bookmark: b,
      kind: 'audio',
      label,
      detailLabel: whole ? label : preciseLabel(b),
      gotoLabel: whole ? 'この曲を頭から再生' : `${start} から再生`,
      thumbUrl,
      isRange,
      isWholeTrack: whole,
      position: b.positionStart,
      positionEnd: whole ? null : b.positionEnd,
      comment: b.comment,
      track: audioTrackOf(files.get(b.fileIndex), b.fileIndex),
      ...annotationFields(annotations.get(annotationKey))
    };
  });
}

/**
 * 範囲の長さの文言。秒は 1/100 秒まで（四捨五入）、端数の無い分・時間は秒を省く
 * （0.35 秒の範囲 / 2 分 05.30 秒の範囲 / 1 時間 02 分 05.50 秒の範囲 / 2 分の範囲）。
 */
export function formatRangeLength(ms: number): string {
  // 整数の 1/100 秒で数える（小数のまま割ると 0.005 境界で丸めがぶれる）
  const totalCs = Math.round(Math.max(0, ms) / 10);
  const cs = totalCs % 100;
  const total = Math.floor(totalCs / 100);
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} 時間`);
  if (h > 0 && (m > 0 || totalCs % 6000 > 0)) parts.push(`${two(m)} 分`);
  else if (m > 0) parts.push(`${m} 分`);
  if (total < 60) parts.push(`${s}.${two(cs)} 秒`);
  else if (totalCs % 6000 > 0) parts.push(`${two(s)}.${two(cs)} 秒`);
  return `${parts.join(' ')}の範囲`;
}
