/**
 * 責務: 再生キューの state と操作 API（置換/追加/ジャンプ/前進/後退/削除/並べ替え/全消去）
 *       + sessionStorage 永続化。
 * 利用元: PersistentAudioProvider
 * 依存: audioQueue 純関数 / audioQueuePersistence
 * 注意: shouldPlayRef / failCountRef は Provider のトラックロード effect・エラー処理と共有する
 *       （ユーザー操作起点の遷移のみ autoplay にし、操作時に失敗カウンタを復帰させるため）。
 *       setQs も返すのは ended/error イベントハンドラ（Provider 側）が前進に使うため。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  appendUnique,
  findPlayableIndex,
  findContentIndex,
  moveQueueItem,
  removeContentTracks,
  removeQueueItem,
  type AudioQueueItem
} from '../utils/audioQueue';
import { subscribeContentsDeleted } from '../utils/contentDeletionBus';
import {
  loadPersistedAudioQueue,
  savePersistedAudioQueue,
  loadPersistedRepeatMode,
  savePersistedRepeatMode
} from './audioQueuePersistence';
import { useAudioResumeEnabled } from '../hooks/viewer/useAudioResumeEnabled';
import type { PlayContentOptions, RepeatMode } from './PersistentAudioContext';

export interface QueueState {
  queue: AudioQueueItem[];
  currentIndex: number;
}

export interface StartOptions {
  startAtMs?: number;
  skipResume: boolean;
}

export const DEFAULT_START: StartOptions = { skipResume: false };
/**
 * キュー内のトラック切替（playAt / next / prev / 自動前進）用。
 * サーバ進捗の resume を無視して常に先頭から再生する
 * （進捗100%のトラックへ切替えると末尾へシーク→即 ended で次へ飛ぶため）。
 * 進捗による再開は playContent（一覧/詳細から開く経路）に限定する。
 */
export const QUEUE_ADVANCE_START: StartOptions = { skipResume: true };

interface AudioQueueOpsDeps {
  audioElRef: RefObject<HTMLAudioElement | null>;
  shouldPlayRef: RefObject<boolean>;
  failCountRef: RefObject<number>;
  setStartOpts: (o: StartOptions) => void;
  setTrackError: (e: string | null) => void;
}

export function useAudioQueueOps({
  audioElRef,
  shouldPlayRef,
  failCountRef,
  setStartOpts,
  setTrackError
}: AudioQueueOpsDeps) {
  const [qs, setQs] = useState<QueueState>(() => loadPersistedAudioQueue());
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => loadPersistedRepeatMode());
  const { resumeEnabled } = useAudioResumeEnabled();
  // playContent の同一トラックガード用。deps に qs を入れると callback の同一性が
  // キュー更新のたびに変わり、呼び出し側（orchestrator の effect）が連鎖再実行するため ref で参照する
  const qsRef = useRef(qs);
  useEffect(() => {
    qsRef.current = qs;
  });
  // resumeEnabled も同じ理由で ref 参照にする。useCallback の deps に直接入れると
  // 設定変更のたびに playContent の identity が変わり、viewer マウント中の effect
  // （content/playContent 依存）が開いている曲へ再実行されてしまう
  const resumeEnabledRef = useRef(resumeEnabled);
  useEffect(() => {
    resumeEnabledRef.current = resumeEnabled;
  });

  useEffect(() => {
    savePersistedAudioQueue(qs.queue, qs.currentIndex);
  }, [qs]);

  useEffect(() => {
    savePersistedRepeatMode(repeatMode);
  }, [repeatMode]);

  const playContent = useCallback(
    (items: AudioQueueItem[], opts?: PlayContentOptions) => {
      if (items.length === 0) return;
      const contentId = items[0].contentId;
      const fileIndex = opts?.fileIndex ?? 0;
      // 再生中のトラックを開き直した場合は何もしない
      // （startOpts を再設定すると useVideoProgress が過去の保存位置へシークし巻き戻るため）。
      // ただし opts.seek（プログレスバー長押し等の明示シーク）は例外的にバイパスし、
      // 指定位置へ必ず反映する
      const cur = qsRef.current.queue[qsRef.current.currentIndex];
      const a = audioElRef.current;
      if (
        cur &&
        cur.contentId === contentId &&
        cur.fileIndex === fileIndex &&
        a &&
        !a.paused &&
        !opts?.seek
      ) {
        return;
      }
      failCountRef.current = 0;
      shouldPlayRef.current = true;
      setTrackError(null);
      // restart は明示的に true の時だけ強制スキップ（?restart=1 由来）。
      // それ以外（false/undefined）は自動再開設定に従う。orchestrator は
      // ?restart=1 が無ければ常に restart:false を渡すため、opts?.restart ?? ... のような
      // nullish coalescing では false が「値あり」と判定され設定が無視されてしまう
      const skipResume = opts?.restart === true ? true : !resumeEnabledRef.current;
      setStartOpts({ startAtMs: opts?.startAtMs, skipResume });
      setQs((s) => {
        // 既にキューへ追加済みの作品を開いた場合は、キューを保ったままジャンプする
        const existing = findContentIndex(s.queue, contentId, fileIndex);
        if (existing >= 0) return { ...s, currentIndex: existing };
        const idx = items.findIndex((i) => i.fileIndex === fileIndex);
        return { queue: items, currentIndex: idx >= 0 ? idx : 0 };
      });
    },
    [audioElRef, shouldPlayRef, failCountRef, setStartOpts, setTrackError]
  );

  /**
   * キューを items で置き換え、**指定位置から**再生する。
   *
   * playContent と分けているのは照合キーが違うため。playContent は「ビューアーが自分の
   * 作品を開く」経路で、先頭作品の contentId でキュー内を探してジャンプする。複数作品の
   * プレイリストで作品Bの行を押すと、先頭にある作品Aの同じ fileIndex へ飛んでしまう。
   * こちらは列そのものを渡し index で位置を決めるので、その取り違えが起きない。
   *
   * 開始は常に先頭から（QUEUE_ADVANCE_START）。進捗による再開は playContent 限定という
   * 既存の契約を崩さない（進捗100%の項目へ入ると末尾へシーク→即 ended→次へ飛ぶ）。
   */
  const playQueue = useCallback(
    (items: AudioQueueItem[], startIndex = 0) => {
      if (items.length === 0) return;
      const requested = startIndex >= 0 && startIndex < items.length ? startIndex : 0;
      // 欠番（指し先が見つからない項目）からは鳴らせないので、後ろへ、無ければ前へ探す
      const index =
        findPlayableIndex(items, requested, 1) >= 0
          ? findPlayableIndex(items, requested, 1)
          : findPlayableIndex(items, requested, -1);
      if (index < 0) return;
      failCountRef.current = 0;
      shouldPlayRef.current = true;
      setTrackError(null);
      setStartOpts(QUEUE_ADVANCE_START);
      setQs({ queue: items, currentIndex: index });
    },
    [shouldPlayRef, failCountRef, setStartOpts, setTrackError]
  );

  const enqueueContent = useCallback((items: AudioQueueItem[]) => {
    setQs((s) => {
      const queue = appendUnique(s.queue, items);
      if (queue === s.queue) return s;
      return { queue, currentIndex: s.currentIndex === -1 ? 0 : s.currentIndex };
    });
  }, []);

  const playAt = useCallback(
    (index: number) => {
      failCountRef.current = 0;
      setTrackError(null);
      setStartOpts(QUEUE_ADVANCE_START);
      setQs((s) => {
        if (index < 0 || index >= s.queue.length) return s;
        // 欠番の行を押しても鳴らせない（表示は残すが再生対象にはしない）
        if (s.queue[index].missing) return s;
        if (index === s.currentIndex) return s;
        shouldPlayRef.current = true;
        return { ...s, currentIndex: index };
      });
    },
    [shouldPlayRef, failCountRef, setStartOpts, setTrackError]
  );

  const next = useCallback(() => {
    setStartOpts(QUEUE_ADVANCE_START);
    setQs((s) => {
      const next = findPlayableIndex(s.queue, s.currentIndex + 1, 1);
      if (next < 0) return s;
      shouldPlayRef.current = true;
      return { ...s, currentIndex: next };
    });
  }, [shouldPlayRef, setStartOpts]);

  const prev = useCallback(() => {
    setStartOpts(QUEUE_ADVANCE_START);
    setQs((s) => {
      const prevIndex = findPlayableIndex(s.queue, s.currentIndex - 1, -1);
      if (prevIndex < 0) {
        // 手前に鳴らせるものが無ければ頭出し
        const a = audioElRef.current;
        if (a) a.currentTime = 0;
        return s;
      }
      shouldPlayRef.current = true;
      return { ...s, currentIndex: prevIndex };
    });
  }, [audioElRef, shouldPlayRef, setStartOpts]);

  const removeAt = useCallback(
    (index: number) => {
      setQs((s) => {
        if (index === s.currentIndex && audioElRef.current && !audioElRef.current.paused) {
          // 再生中トラックの削除は次のトラックへ再生を引き継ぐ
          shouldPlayRef.current = true;
        }
        return removeQueueItem(s.queue, index, s.currentIndex);
      });
    },
    [audioElRef, shouldPlayRef]
  );

  const reorder = useCallback((from: number, to: number) => {
    setQs((s) => moveQueueItem(s.queue, from, to, s.currentIndex));
  }, []);

  /**
   * 削除された作品のトラックをキューから一掃する。
   * キューが空になれば currentItem が null になりミニプレイヤーが自動的に消える。
   */
  const dropContents = useCallback(
    (contentIds: number[]) => {
      setQs((s) => {
        const next = removeContentTracks(s.queue, contentIds, s.currentIndex);
        if (next.queue === s.queue) return s;
        failCountRef.current = 0;
        setTrackError(null);
        // 再生中トラックが消えた場合は残ったトラックへ再生を引き継ぐ（removeAt と同じ判断）
        const cur = s.queue[s.currentIndex];
        if (cur && contentIds.includes(cur.contentId) && next.currentIndex >= 0) {
          if (audioElRef.current && !audioElRef.current.paused) shouldPlayRef.current = true;
        }
        return next;
      });
    },
    [audioElRef, shouldPlayRef, failCountRef, setTrackError]
  );

  // 削除操作（ゴミ箱移動 / 完全削除）を受けて即座にキューを掃除する。
  // 再生中トラックがバッファ済みだと 404 が起きないまま鳴り続けるため、通知経路が必要。
  useEffect(() => subscribeContentsDeleted(dropContents), [dropContents]);

  const clearQueue = useCallback(() => {
    const a = audioElRef.current;
    setQs((s) => {
      const cur = s.queue[s.currentIndex];
      // 再生中は現在トラックだけ残して再生を継続する（停止中は全消去）
      if (cur && a && !a.paused) return { queue: [cur], currentIndex: 0 };
      return { queue: [], currentIndex: -1 };
    });
  }, [audioElRef]);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((m) => (m === 'none' ? 'all' : m === 'all' ? 'one' : 'none'));
  }, []);

  return {
    qs,
    setQs,
    repeatMode,
    setRepeatMode,
    cycleRepeatMode,
    playContent,
    playQueue,
    enqueueContent,
    playAt,
    next,
    prev,
    removeAt,
    reorder,
    clearQueue,
    dropContents
  };
}
