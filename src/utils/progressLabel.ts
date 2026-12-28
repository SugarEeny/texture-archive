import { formatTime } from './formatTime';

const IMAGE_TYPES = new Set(['image']);
const VIDEO_AUDIO_TYPES = new Set(['video', 'audio', 'voice']);
const PAGE_TYPES = new Set(['manga', 'cg']);
// 文章（novel）: 位置 = グローバル文字オフセット / 長さ = 総文字数
const TEXT_TYPES = new Set(['novel']);

/** 文字オフセット → 読了率(%)。総文字数が未確定なら null */
function textPercent(position: number, totalLength: number): number {
  return Math.round((position / totalLength) * 100);
}

// ビューアー側の formatTime（秒 → h:mm:ss / m:ss）に委譲して表記を統一する
export function formatMs(ms: number): string {
  return formatTime(ms / 1000);
}

interface ProgressLabelArgs {
  contentTypeId: string;
  lastReadPosition: number | null;
  lastReadFileIndex: number | null;
  currentFileLength: number | null;
  fileCount: number;
}

export function formatProgressLabel({
  contentTypeId,
  lastReadPosition,
  lastReadFileIndex,
  currentFileLength,
  fileCount
}: ProgressLabelArgs): string | null {
  if (PAGE_TYPES.has(contentTypeId)) {
    if (lastReadPosition == null || currentFileLength == null) return null;
    if (lastReadPosition <= 1 || lastReadPosition >= currentFileLength) return null;
    return `${lastReadPosition} / ${currentFileLength}`;
  }

  if (IMAGE_TYPES.has(contentTypeId)) {
    if (lastReadPosition == null) return null;
    if (lastReadPosition <= 1 || lastReadPosition >= fileCount) return null;
    return `${lastReadPosition} / ${fileCount}`;
  }

  if (VIDEO_AUDIO_TYPES.has(contentTypeId)) {
    if (lastReadPosition == null || currentFileLength == null) return null;
    if (lastReadPosition === 0 || lastReadPosition === currentFileLength) return null;
    const timeStr = `${formatMs(lastReadPosition)} / ${formatMs(currentFileLength)}`;
    if (fileCount > 1 && lastReadFileIndex != null) {
      return `No.${lastReadFileIndex + 1}/${fileCount} - ${timeStr}`;
    }
    return timeStr;
  }

  if (TEXT_TYPES.has(contentTypeId)) {
    if (lastReadPosition == null || currentFileLength == null || currentFileLength <= 0)
      return null;
    if (lastReadPosition <= 0 || lastReadPosition >= currentFileLength) return null;
    return `${textPercent(lastReadPosition, currentFileLength)}%`;
  }

  return null;
}

// positionPercent (0-100) を ms に変換する。currentFileLength が null なら null を返す。
export function computeSeekMs(
  positionPercent: number,
  currentFileLength: number | null
): number | null {
  if (currentFileLength == null) return null;
  return Math.round(
    Math.max(0, Math.min(currentFileLength, (positionPercent / 100) * currentFileLength))
  );
}

/**
 * positionPercent (0-100) を文章のグローバル文字オフセットへ変換する。
 * 総文字数（ContentFile.length、ビューアーが write-once で登録）が無ければ null。
 */
export function computeSeekOffset(
  positionPercent: number,
  currentFileLength: number | null
): number | null {
  if (currentFileLength == null || currentFileLength <= 0) return null;
  const maxOffset = currentFileLength - 1;
  return Math.max(0, Math.min(maxOffset, Math.round((positionPercent / 100) * maxOffset)));
}

export function computeSeekPage(
  positionPercent: number,
  contentTypeId: string,
  fileCount: number,
  currentFileLength: number | null
): number | null {
  if (PAGE_TYPES.has(contentTypeId)) {
    if (currentFileLength == null) return null;
    return Math.max(
      1,
      Math.min(currentFileLength, Math.round((positionPercent / 100) * currentFileLength))
    );
  }
  if (IMAGE_TYPES.has(contentTypeId)) {
    const idx = Math.max(
      0,
      Math.min(fileCount - 1, Math.round((positionPercent / 100) * (fileCount - 1)))
    );
    return idx + 1;
  }
  return null;
}

export function formatSeekLabel(
  positionPercent: number,
  contentTypeId: string,
  fileCount: number,
  currentFileLength: number | null
): string | null {
  if (PAGE_TYPES.has(contentTypeId)) {
    if (currentFileLength == null) return null;
    const page = Math.max(
      1,
      Math.min(currentFileLength, Math.round((positionPercent / 100) * currentFileLength))
    );
    return `${page} / ${currentFileLength}`;
  }
  if (IMAGE_TYPES.has(contentTypeId)) {
    const page = computeSeekPage(positionPercent, contentTypeId, fileCount, currentFileLength)!;
    return `${page} / ${fileCount}`;
  }
  if (VIDEO_AUDIO_TYPES.has(contentTypeId)) {
    const ms = computeSeekMs(positionPercent, currentFileLength);
    if (ms == null || currentFileLength == null) return null;
    return `${formatMs(ms)} / ${formatMs(currentFileLength)}`;
  }
  if (TEXT_TYPES.has(contentTypeId)) {
    // ページ数はレイアウト依存で一覧側では確定できないため読了率で示す
    if (currentFileLength == null || currentFileLength <= 0) return null;
    return `${Math.round(positionPercent)}%`;
  }
  return null;
}

interface DetailProgressArgs {
  contentTypeId: string;
  /** 通しページ数。0 = 非ビューア対応 or 未確定 */
  totalPages: number;
  files: Array<{ fileIndex: number; length: number | null }>;
  progress: Array<{ fileIndex: number; position: number; isFinished: boolean }>;
  progressPercent: number | null;
  isCompleted: boolean;
}

/**
 * 詳細ページの左レールに出す進捗ラベル（リファレンス DetailB の「79 / 128 ページ」）。
 *
 * **カード用の `formatProgressLabel` とは出さない条件が違う。** あちらはサムネイルの上に
 * 重ねるので、1ページ目や読了直後など「言うことが無い」場面では null を返して何も出さない。
 * こちらは進捗バーの右肩なので、バーが出ている限り必ず数を添える。
 *
 * 単位は種別で変わる。ページ物は「N / M ページ」、時間物は「12:34 / 45:00」、
 * 小説（位置＝文字オフセット）と分母を持たない作品は % のまま。
 */
export function formatDetailProgressLabel(args: DetailProgressArgs): string | null {
  const { progressPercent } = args;
  if (progressPercent == null) return null;
  if (args.isCompleted) return '読了';
  const percentLabel = `${progressPercent}%`;

  if (PAGE_TYPES.has(args.contentTypeId) || IMAGE_TYPES.has(args.contentTypeId)) {
    const current = throughPage(args);
    if (current == null || args.totalPages <= 0) return percentLabel;
    return `${current} / ${args.totalPages} ページ`;
  }

  if (VIDEO_AUDIO_TYPES.has(args.contentTypeId)) {
    const spot = latestSpot(args);
    const length = spot && args.files.find((f) => f.fileIndex === spot.fileIndex)?.length;
    if (!spot || !length || length <= 0) return percentLabel;
    return `${formatMs(spot.position)} / ${formatMs(length)}`;
  }

  return percentLabel;
}

/** 進んでいる中で最も後ろのファイル。「今いる場所」を1つに決める */
function latestSpot(args: DetailProgressArgs) {
  const read = args.progress.filter((p) => p.position > 0 || p.isFinished);
  if (read.length === 0) return null;
  return read.reduce((a, b) => (a.fileIndex >= b.fileIndex ? a : b));
}

/**
 * ページ物の現在位置を**通しページへ直す**。
 * 分母の totalPages が通しなので、分子を「今のファイルの中の位置」のままにすると
 * 2冊目の3ページ目が 3 / 260 になって比率が嘘になる。
 */
function throughPage(args: DetailProgressArgs): number | null {
  const current = latestSpot(args);
  if (!current) return null;
  let offset = 0;
  for (const file of args.files) {
    if (file.fileIndex >= current.fileIndex) continue;
    offset += file.length ?? 0;
  }
  return offset + current.position;
}
