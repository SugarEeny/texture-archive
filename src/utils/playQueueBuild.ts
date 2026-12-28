import type { AudioQueueItem } from './audioQueue';
import { playQueueKindOf } from './audioQueue';
import { MAX_QUEUE_TRACKS } from '../types/playlist';
import type { PlaylistItemDto, PlaylistItemInput, PlayQueueTrackDto } from '../types/playlist';
import type { Content } from '../types/ui';

/**
 * プレイリスト／展開 API の結果から再生キューを組み立てる。
 *
 * **fileIndex は指し先が動く**。server/helpers/contentFiles.ts の upsert は
 * `contentId_fileIndex` をキーに fileName を update するので、ディスク上のファイルが
 * 1つ増減すると（名前順に採番し直されて）同じ fileIndex が別のファイルを指す。
 * そこで保存時の fileName を鍵に引き直す。
 *
 * 解決できなかった項目は **missing として残す**（黙って消すとユーザーが
 * 「何が入っていたか」を失い、直す手段も無くなる）。再生時は playQueueDispatch が飛ばす。
 */

/** 上限。サーバの展開 API と同じ値であることを下のテストで突き合わせる */
export { MAX_QUEUE_TRACKS };

export interface BuildResult {
  queue: AudioQueueItem[];
  /** 上限で打ち切ったか */
  truncated: boolean;
  /** 解決できなかった項目数（画面の注意表示に使う） */
  missingCount: number;
}

type ContentFile = NonNullable<Content['files']>[number];

/**
 * fileIndex → fileName の順で引く。
 *
 * **fileName が null 同士を「一致」と見なさない**。null は「名前が分からない」であって
 * 「同じ名前」ではないので、別ファイルへ誤ってスナップする。
 */
function resolveFile(files: ContentFile[], item: PlaylistItemDto): ContentFile | null {
  const byIndex = files.find((f) => f.fileIndex === item.fileIndex);
  if (byIndex && (item.fileName == null || byIndex.fileName === item.fileName)) return byIndex;
  if (item.fileName == null) return byIndex ?? null;
  return files.find((f) => f.fileName != null && f.fileName === item.fileName) ?? null;
}

/** 解決できなかった項目。並びを保つためキューには残し、再生時に飛ばす */
function missingItem(item: PlaylistItemDto, content: Content | undefined): AudioQueueItem {
  return {
    contentId: item.contentId,
    fileIndex: item.fileIndex,
    kind: playQueueKindOf(content?.type),
    fileName: item.fileName,
    durationMs: null,
    contentTitle: content?.title ?? '',
    thumbnailUrl: content?.thumbnailUrl ?? null,
    missing: true
  };
}

/**
 * プレイリストの詳細（items + 重複排除された contents）からキューを組む。
 *
 * contents に居ない作品（論理削除済み・視聴制限で落ちた）は missing になる —
 * サーバが閲覧者の権限で解決した結果をそのまま尊重する。
 */
export function buildQueueFromPlaylist(
  items: PlaylistItemDto[],
  contents: Content[],
  limit = MAX_QUEUE_TRACKS
): BuildResult {
  // ループ内で配列 find を回さない（O(n×m) を作らない）
  const byId = new Map(contents.map((c) => [c.id, c]));
  const queue: AudioQueueItem[] = [];
  let missingCount = 0;
  let truncated = false;

  for (const item of items) {
    if (queue.length >= limit) {
      truncated = true;
      break;
    }
    const content = byId.get(item.contentId);
    const file = content?.files ? resolveFile(content.files, item) : null;
    if (!content || !file) {
      queue.push(missingItem(item, content));
      missingCount += 1;
      continue;
    }
    queue.push({
      contentId: content.id,
      fileIndex: file.fileIndex,
      kind: playQueueKindOf(content.type),
      fileName: file.fileName,
      originalName: file.originalName,
      durationMs: file.length,
      contentTitle: content.title,
      thumbnailUrl: content.thumbnailUrl ?? null,
      version: content.updatedAt,
      trackTitle: file.trackTitle,
      trackArtist: file.trackArtist
    });
  }

  return { queue, truncated, missingCount };
}

/**
 * 「今の絞り込み結果を再生」の展開結果からキューを組む。
 * サーバが解決済みなので引き直しは要らず、形を写すだけ。
 */
export function buildQueueFromTracks(tracks: PlayQueueTrackDto[]): AudioQueueItem[] {
  return tracks.map((t) => ({
    contentId: t.contentId,
    fileIndex: t.fileIndex,
    kind: t.kind,
    fileName: t.fileName,
    durationMs: t.durationMs,
    contentTitle: t.contentTitle,
    thumbnailUrl: t.thumbnailUrl,
    version: t.version,
    trackTitle: t.trackTitle,
    trackArtist: t.trackArtist,
    albumName: t.albumName,
    originalName: t.originalName
  }));
}

/**
 * キューをプレイリストへ保存する形にする。
 *
 * **欠番も落とさない**。欠番は「保存時の contentId + fileIndex + fileName」を持っており、
 * 作品側が戻れば（復元・視聴制限の解除・ファイル名の復旧）また引き直せる。
 * ここで捨てると二度と戻らない。
 */
export function toPlaylistItems(queue: AudioQueueItem[]): PlaylistItemInput[] {
  return queue.map((i) => ({
    contentId: i.contentId,
    fileIndex: i.fileIndex,
    fileName: i.fileName
  }));
}
