/**
 * 責務: モーメント（ブックマーク＋注釈）の**種別に依らない中核状態管理**。しおり一覧（絞り込み
 *       なし）・保存・削除・編集対象・開始位置(startMs)・情報モーダルの開閉を扱う。動画/音声で
 *       共通して使えるよう、一覧パネルや戻るボタン連携などの UI 都合は持たない。
 * 利用元: useVideoBookmarkModals（動画固有の一覧パネル・戻るボタン連携・fileIndex 絞り込みで
 *         ラップして使う）。今後 audio ビューアーからも直接利用する想定。
 * 依存: useVideoBookmarks（追加・削除は楽観的更新、編集は handleEdit）/ 呼び出し元から注入される
 *       useVideoMomentAnnotations の戻り値（ma）/ utils/mediaClock（openInfo の現在位置は原本の時刻）
 * 注意:
 *   - `bookmarks` は fileIndex で絞り込まない。**絞り込みは呼び出し側の責務**（動画は現在
 *     ファイルのものだけを一覧・シークバーに出すため useVideoBookmarkModals 側で filter する。
 *     音声は全トラックのしおりをトラック名つきで出すため絞り込まない）。
 *   - `openEdit` は一覧パネルを閉じるなどの UI 副作用を持たない。動画固有のそれは呼び出し側で
 *     openEdit をラップして足す。
 *   - `mediaRef` は `<video>`/`<audio>` どちらも受け付ける（`HTMLMediaElement`）。openInfo で
 *     現在位置(秒)を ms へ四捨五入して startMs に入れる。
 *   - `openRange`（A-B 区間リピートの「しおりとして保存」から呼ぶ。第15段）は新規モードで
 *     開き、`initialEndMs` に B を入れて `MomentInfoModal` の範囲初期値に使う。`openInfo`/
 *     `openEdit` は毎回新しいモーダルセッションの開始なので、前回の `openRange` が残した
 *     `initialEndMs` を必ず undefined へ戻す（残すと無関係な点しおりの編集にまで前回の
 *     区間終了が紛れ込む）。
 *   - 曲単体のしおり（kind === 'file'、音声のみ）: `toggleTrack(fileIndex)` が 1 件以上あれば全削除・
 *     無ければ追加。処理中は ref で再入を弾き `trackBusy` を返す（連打でサーバーの冪等に頼らない）。
 *     `saveMoment`（編集）は曲単体なら positionEnd を送らず、注釈は `file` 鍵へ。`deleteMoment` も
 *     曲単体なら file 注釈を消す。
 *   - 編集の保存（saveMoment）は useVideoBookmarks.handleEdit を通し、成功したら一覧へすぐ反映する。
 */
import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useVideoBookmarks } from './useVideoBookmarks';
import type { ContentDetailBookmark } from '../../types/ui';
import type { BookmarkState } from '../../components/viewer/MomentBookmarkFields';
import type { useVideoMomentAnnotations } from './useVideoMomentAnnotations';
import { readMediaTime } from '../../utils/mediaClock';

export function useMomentEditor(
  contentId: number,
  initial: ContentDetailBookmark[],
  /** <video> / <audio> のどちらも来る。openInfo で現在位置を読むのに使う */
  mediaRef: RefObject<HTMLMediaElement | null>,
  /** 新規しおりのファイルアンカーに使う */
  fileIndex: number,
  ma: ReturnType<typeof useVideoMomentAnnotations>
) {
  const { bookmarks, handleAdd, handleAddTrack, handleEdit, handleDelete } = useVideoBookmarks(
    contentId,
    initial
  );
  const [infoOpen, setInfoOpen] = useState(false);
  const [startMs, setStartMs] = useState(0);
  /** null = 新規モード / 非null = 編集対象のブックマーク */
  const [editingBookmark, setEditingBookmark] = useState<ContentDetailBookmark | null>(null);
  /** openRange で持ち込んだ A-B 区間の終了(ms)。新規モードの範囲初期値に使う */
  const [initialEndMs, setInitialEndMs] = useState<number | undefined>(undefined);

  const [trackBusy, setTrackBusy] = useState(false);
  const trackBusyRef = useRef(false);

  const openInfo = () => {
    setEditingBookmark(null);
    setInitialEndMs(undefined);
    setStartMs(Math.round((mediaRef.current ? readMediaTime(mediaRef.current) : 0) * 1000));
    setInfoOpen(true);
  };

  const openEdit = (bookmark: ContentDetailBookmark) => {
    setEditingBookmark(bookmark);
    setInitialEndMs(undefined);
    setStartMs(bookmark.positionStart);
    setInfoOpen(true);
  };

  /** A-B 区間リピートの「しおりとして保存」から呼ぶ。新規モード・種別=範囲で開く */
  const openRange = (rangeStartMs: number, rangeEndMs: number) => {
    setEditingBookmark(null);
    setStartMs(rangeStartMs);
    setInitialEndMs(rangeEndMs);
    setInfoOpen(true);
  };

  /** ブックマーク＋注釈を同一 ms で保存 */
  async function saveMoment(
    positionMs: number,
    bmState: BookmarkState,
    score: number | null,
    tags: { id?: number | null; name?: string }[]
  ): Promise<void> {
    const endMs = bmState.isRange ? bmState.endMs : undefined;

    if (editingBookmark?.kind === 'file') {
      // 曲単体: 時刻を持たないので positionEnd は送らない。注釈は file 鍵
      await handleEdit(editingBookmark.id, bmState.comment.trim() || null);
      await ma.save(editingBookmark.fileIndex, 'file', { score, tags });
      return;
    }

    if (editingBookmark) {
      // 編集: コメント＋positionEnd を1回の PATCH で更新
      await handleEdit(editingBookmark.id, bmState.comment.trim() || null, endMs ?? null);
    } else {
      // 新規: ブックマーク作成（fileIndex を渡してファイルアンカーをサーバに保存）
      await handleAdd(positionMs, bmState.comment.trim() || undefined, endMs, fileIndex);
    }

    // 注釈を保存（score も tags も空なら削除される）
    const annotationFileIndex = editingBookmark?.fileIndex ?? fileIndex;
    await ma.save(annotationFileIndex, positionMs, { score, tags });
  }

  /**
   * 現在のファイルの positionMs に点のしおりを足すだけ（空状態のボタン用）。
   * saveMoment は editingBookmark があると更新へ回るため流用しない。
   */
  async function addAt(positionMs: number): Promise<void> {
    await handleAdd(positionMs, undefined, undefined, fileIndex);
  }

  /** ブックマーク＋注釈を両方削除 */
  async function deleteMoment(bookmark: ContentDetailBookmark): Promise<void> {
    await handleDelete(bookmark.id);
    const key = bookmark.kind === 'file' ? 'file' : bookmark.positionStart;
    await ma.save(bookmark.fileIndex, key, { score: null, tags: [] });
  }

  /** その曲の曲単体しおりを、あれば全部外し、無ければ付ける。処理中は再入しない */
  async function toggleTrack(trackIndex: number): Promise<void> {
    if (trackBusyRef.current) return;
    trackBusyRef.current = true;
    setTrackBusy(true);
    try {
      const existing = bookmarks.filter((b) => b.kind === 'file' && b.fileIndex === trackIndex);
      if (existing.length === 0) {
        await handleAddTrack(trackIndex);
      } else {
        for (const b of existing) await deleteMoment(b);
      }
    } finally {
      trackBusyRef.current = false;
      setTrackBusy(false);
    }
  }

  return {
    /** 全 fileIndex のしおり。絞り込みは呼び出し側の責務 */
    bookmarks,
    infoOpen,
    setInfoOpen,
    startMs,
    editingBookmark,
    /** openRange で入れた区間終了(ms)。MomentInfoModal の initialEndMs にそのまま渡す */
    initialEndMs,
    openInfo,
    openEdit,
    openRange,
    saveMoment,
    addAt,
    deleteMoment,
    toggleTrack,
    /** toggleTrack の処理中（ボタンの無効化用） */
    trackBusy
  };
}
