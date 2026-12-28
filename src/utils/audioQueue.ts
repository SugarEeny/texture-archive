import type { ContentDetail } from '../types/ui';
import type { CardActiveItem } from './cardActiveItem';
import { isVideoContentType } from './contentTypeGroups';

/**
 * キュー項目をどちらの再生装置へ流すか。
 *
 * **optional にしない**。sessionStorage から復元した旧形式の項目が undefined で流れ込むと、
 * 装置の振り分けが全て音声側へ落ちて動画作品が音声エンドポイントを叩く。旧キーは読まない
 * 方針（audioQueuePersistence の ta:playQueue）と必ずセットで必須にする。
 */
export type PlayQueueKind = 'audio' | 'video';

/** contentTypeId から装置を決める。判定の単一情報源は contentTypeGroups */
export function playQueueKindOf(contentTypeId: string | undefined): PlayQueueKind {
  return isVideoContentType(contentTypeId) ? 'video' : 'audio';
}

/** 再生キューの 1 トラック。contentId + fileIndex で一意 */
export interface AudioQueueItem {
  contentId: number;
  fileIndex: number;
  /** どちらの再生装置へ流すか */
  kind: PlayQueueKind;
  /** 実ファイル名（表示は utils/audioTrackLabel 経由でフォールバックさせる） */
  fileName: string | null;
  /** 採録から取り込んだ元の名前。表示にだけ使う（鍵は fileName） */
  originalName?: string | null;
  /** ContentFile.length（ms） */
  durationMs: number | null;
  contentTitle: string;
  thumbnailUrl: string | null;
  /** キャッシュバスト用（content.updatedAt） */
  version?: string;
  // 音声の埋め込みタグ。sessionStorage に旧形式のキューが残るため optional。
  // albumName は一覧カードの payload に無いので、カード由来のキューでは undefined
  trackTitle?: string | null;
  trackArtist?: string | null;
  albumName?: string | null;
  /**
   * 指し先のファイルが見つからなかった（欠番）。プレイリストの項目が、作品側の
   * ファイル増減・論理削除・視聴制限で解決できなかったときに立つ。
   * **黙って消さずキューに残す**（ユーザーが自分で外せるように）。再生時は飛ばす。
   */
  missing?: boolean;
}

type DetailSource = Pick<
  ContentDetail,
  'id' | 'title' | 'thumbnailUrl' | 'files' | 'updatedAt' | 'contentTypeId'
>;

export function queueItemsFromDetail(detail: DetailSource): AudioQueueItem[] {
  const kind = playQueueKindOf(detail.contentTypeId);
  return detail.files.map((f) => ({
    contentId: detail.id,
    fileIndex: f.fileIndex,
    kind,
    fileName: f.fileName,
    originalName: f.originalName,
    durationMs: f.length,
    contentTitle: detail.title,
    thumbnailUrl: detail.thumbnailUrl,
    version: detail.updatedAt,
    trackTitle: f.trackTitle,
    trackArtist: f.trackArtist,
    albumName: f.albumName
  }));
}

export function queueItemsFromCard(item: CardActiveItem, updatedAt?: string): AudioQueueItem[] {
  const kind = playQueueKindOf(item.contentTypeId);
  return item.files.map((f) => ({
    contentId: item.id,
    fileIndex: f.fileIndex,
    kind,
    fileName: f.fileName,
    originalName: f.originalName,
    durationMs: f.length,
    contentTitle: item.title,
    thumbnailUrl: item.thumbnailUrl,
    version: updatedAt,
    trackTitle: f.trackTitle,
    trackArtist: f.trackArtist
  }));
}

/** カードの指定トラック 1 件だけのキューアイテム（右クリックのトラック単体追加用） */
export function queueTrackFromCard(
  item: CardActiveItem,
  fileIndex: number,
  updatedAt?: string
): AudioQueueItem[] {
  return queueItemsFromCard(item, updatedAt).filter((i) => i.fileIndex === fileIndex);
}

/**
 * from から dir 方向で最初の**再生できる**（欠番でない）位置。
 * 見つからなければ -1（全部欠番なら誰も鳴らせないので停止する）。
 *
 * 欠番の項目は黙って消さずキューに残すので、「次へ」の類はここを通して飛ばす。
 * 再生の driver（要素イベント）側で飛ばすと、全件欠番のキューで無限ループになる。
 */
export function findPlayableIndex(queue: AudioQueueItem[], from: number, dir: 1 | -1 = 1): number {
  for (let i = from; i >= 0 && i < queue.length; i += dir) {
    if (!queue[i].missing) return i;
  }
  return -1;
}

/**
 * キュー項目の一意キー。**dnd-kit の sortable id と重複判定の唯一の出典**。
 *
 * 以前は appendUnique・QueuePanel の SortableContext・QueueRow の useSortable が
 * それぞれ同じ文字列を独立に組み立てていた。片方だけ変えると onDragEnd の indexOf が
 * -1 を返して**例外もログも出ないまま並べ替えが効かなくなる**ので1箇所へ寄せる。
 *
 * `trackKey`（version を含むキャッシュバスト鍵）と MediaSession の key
 * （'video:'/'audio:' 接頭辞で装置切替時の再発行を担う）は**別物なので寄せない**。
 */
export const queueRowId = (i: AudioQueueItem): string => `${i.contentId}:${i.fileIndex}`;

const keyOf = queueRowId;

/** 末尾に追加。contentId+fileIndex の重複はスキップ。全て重複なら元配列を返す */
export function appendUnique(queue: AudioQueueItem[], items: AudioQueueItem[]): AudioQueueItem[] {
  const existing = new Set(queue.map(keyOf));
  const added = items.filter((i) => !existing.has(keyOf(i)));
  return added.length === 0 ? queue : [...queue, ...added];
}

export interface QueueUpdate {
  queue: AudioQueueItem[];
  currentIndex: number;
}

/** from → to へ移動し、currentIndex を追従リマップする */
export function moveQueueItem(
  queue: AudioQueueItem[],
  from: number,
  to: number,
  currentIndex: number
): QueueUpdate {
  const invalid = from < 0 || from >= queue.length || to < 0 || to >= queue.length || from === to;
  if (invalid) return { queue, currentIndex };
  const next = [...queue];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  let idx = currentIndex;
  if (from === currentIndex) idx = to;
  else if (from < currentIndex && to >= currentIndex) idx = currentIndex - 1;
  else if (from > currentIndex && to <= currentIndex) idx = currentIndex + 1;
  return { queue: next, currentIndex: idx };
}

/** index を削除し、currentIndex をリマップする（再生中削除は同位置=次トラックを指す） */
export function removeQueueItem(
  queue: AudioQueueItem[],
  index: number,
  currentIndex: number
): QueueUpdate {
  if (index < 0 || index >= queue.length) return { queue, currentIndex };
  const next = queue.filter((_, i) => i !== index);
  if (next.length === 0) return { queue: next, currentIndex: -1 };
  let idx = currentIndex;
  if (index < currentIndex) idx = currentIndex - 1;
  return { queue: next, currentIndex: Math.min(idx, next.length - 1) };
}

/**
 * 指定 contentId 群のトラックを全て除去し、currentIndex をリマップする
 * （削除された作品のキュー掃除用。除去対象が無ければ元配列をそのまま返す）。
 */
export function removeContentTracks(
  queue: AudioQueueItem[],
  contentIds: readonly number[],
  currentIndex: number
): QueueUpdate {
  const targets = new Set(contentIds);
  const next = queue.filter((i) => !targets.has(i.contentId));
  if (next.length === queue.length) return { queue, currentIndex };
  if (next.length === 0) return { queue: next, currentIndex: -1 };
  // 除去された分だけ前に詰める。再生中トラック自体が消えた場合は
  // 同じ位置＝次のトラックを指す（removeQueueItem と同じセマンティクス）
  const removedBefore = queue.slice(0, currentIndex).filter((i) => targets.has(i.contentId)).length;
  return { queue: next, currentIndex: Math.min(currentIndex - removedBefore, next.length - 1) };
}

/** contentId（+ 任意で fileIndex）に一致する最初のトラック位置。無ければ -1 */
export function findContentIndex(
  queue: AudioQueueItem[],
  contentId: number,
  fileIndex?: number
): number {
  return queue.findIndex(
    (i) => i.contentId === contentId && (fileIndex === undefined || i.fileIndex === fileIndex)
  );
}

/** 複数作品のトラックが混在しているか */
export function isMixedQueue(queue: AudioQueueItem[]): boolean {
  return new Set(queue.map((i) => i.contentId)).size > 1;
}

/** 音声トラックの配信 URL（server/routes/audio.ts の直配信エンドポイント） */
export function buildAudioFileUrl(contentId: number, fileIndex: number, version?: string): string {
  const v = version ? `&v=${encodeURIComponent(version)}` : '';
  return `/api/contents/${contentId}/audio/file?fileIndex=${fileIndex}${v}`;
}
