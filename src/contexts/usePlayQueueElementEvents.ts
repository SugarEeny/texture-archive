import { useCallback, useEffect } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { api } from '../services/api';
import { invalidateCache } from '../hooks/useContentsCache';
import { QUEUE_ADVANCE_START, type StartOptions, type QueueState } from './useAudioQueueOps';
import { isAudioTrackGone } from './audioTrackAvailability';
import type { RepeatMode } from './PersistentAudioContext';
import { findPlayableIndex, type AudioQueueItem } from '../utils/audioQueue';
import { viewerContentId } from '../utils/routePredicates';
import { isQueueAdvanceHeld } from './queueAdvanceHold';
import { isProgressWriteSuppressed } from '../utils/bookmarkListProgressSuppression';

/**
 * 責務: 再生装置の要素イベントを購読し、キューを前進させる。
 *       `<audio>` は ended / error / playing、`<video>` は ended のみ。
 * 利用元: PersistentAudioProvider
 * 依存: useAudioQueueOps の setQs / QUEUE_ADVANCE_START / audioTrackAvailability / routePredicates
 * 注意:
 *   - **自動前進には2系統ある**。ユーザー操作系（playAt / next / prev）は useAudioQueueOps 側、
 *     要素イベント系（ended / error）がここ。要素を直接触る処理（currentTime=0 / play()）を
 *     含むのはこちらだけなので、装置ごとの分岐が要るのもこちら側になる。
 *   - **ref はこのフックで作らず引数で受け取る**。フックの戻り値に ref を含めると
 *     `src/contexts/**` では react-hooks/refs が全プロパティアクセスを誤検知する
 *     （scoped off なのは `src/hooks/viewer/**` だけ）。
 *   - deps に `qs` を入れず qsRef 経由で読む。入れるとキューが動くたびに3つのリスナが
 *     張り直され、再生中にイベントを取りこぼす瞬間が生まれる。
 */
export interface PlayQueueElementEventsDeps {
  audioElRef: RefObject<HTMLAudioElement | null>;
  /** 永続 `<video>`。キュー駆動の動画が終わった時も同じ前進処理を通す */
  videoElRef: RefObject<HTMLVideoElement | null>;
  /** キュー由来の動画セッションが開いているか。単発視聴の ended でキューを動かさないための門 */
  videoQueueDrivenRef: RefObject<boolean>;
  /** 最新のパス名。視聴済みを送ってよいか（＝その作品のビューアーに居るか）の判定に使う */
  pathnameRef: RefObject<string>;
  /** 動画の再生記述子が取れなかった理由。キュー駆動ならその項目を飛ばす */
  videoError: string | null;
  /** 最新の再生中アイテム。Provider が毎レンダー更新する */
  currentItemRef: RefObject<AudioQueueItem | null>;
  /** 最新のキュー状態。deps に入れないための ref ミラー */
  qsRef: RefObject<QueueState>;
  /** 次のロードで自動再生するか（ユーザー操作起点の遷移でのみ true にする） */
  shouldPlayRef: RefObject<boolean>;
  /** エラー自動スキップの連続失敗数。キュー長以上で停止＝無限ループ防止 */
  failCountRef: RefObject<number>;
  setQs: Dispatch<SetStateAction<QueueState>>;
  setStartOpts: (o: StartOptions) => void;
  setTrackError: (e: string | null) => void;
  dropContents: (contentIds: number[]) => void;
  repeatMode: RepeatMode;
}

export function usePlayQueueElementEvents({
  audioElRef,
  videoElRef,
  videoQueueDrivenRef,
  pathnameRef,
  videoError,
  currentItemRef,
  qsRef,
  shouldPlayRef,
  failCountRef,
  setQs,
  setStartOpts,
  setTrackError,
  dropContents,
  repeatMode
}: PlayQueueElementEventsDeps): void {
  /**
   * 今の項目を諦めて次へ進める。**キュー長ぶん連続で失敗したら止める** —
   * 全件が再生できないキューで無限に前進し続けるのを防ぐループガード。
   */
  const skipCurrent = useCallback(
    (message: string) => {
      failCountRef.current += 1;
      setStartOpts(QUEUE_ADVANCE_START);
      setQs((s) => {
        if (failCountRef.current >= s.queue.length || s.queue.length === 0) {
          if (s.queue.length > 0) setTrackError(message);
          return s;
        }
        shouldPlayRef.current = true;
        const nextIndex = s.currentIndex >= s.queue.length - 1 ? 0 : s.currentIndex + 1;
        return { ...s, currentIndex: nextIndex };
      });
    },
    // *Ref / setStartOpts / setTrackError は参照が安定している
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setQs]
  );

  /**
   * 動画の再生記述子が取れない（削除済み・変換未了など）項目を飛ばす。
   *
   * **キュー駆動のときだけ**。単発視聴のエラーはビューアーの表示と
   * useVideoSessionLifetime の終了判断に委ねる。
   */
  useEffect(() => {
    if (!videoError || !videoQueueDrivenRef.current) return;
    skipCurrent('この作品は再生できません');
    // videoQueueDrivenRef は ref のため deps に含めない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoError, skipCurrent]);

  useEffect(() => {
    const a = audioElRef.current;
    if (!a) return;

    const onEnded = (el: HTMLMediaElement) => () => {
      const item = currentItemRef.current;
      if (item && !isProgressWriteSuppressed()) {
        const pos = item.durationMs ?? Math.round((el.duration || 0) * 1000);
        // 音だけで流し切った動画は「見終わった」ではない（D12）
        const finished =
          item.kind === 'audio' || viewerContentId(pathnameRef.current) === item.contentId;
        api
          .putVideoProgress(item.contentId, pos, {
            fileIndex: item.fileIndex,
            ...(finished ? { isFinished: true } : {})
          })
          .then(() => invalidateCache())
          .catch(() => {});
      }
      // 連続再生が送りを持つ間は、進捗だけ残してキューを動かさない（止めた曲の続きが鳴る競合の防止）
      if (isQueueAdvanceHeld()) return;
      setStartOpts(QUEUE_ADVANCE_START);
      // 1曲リピート / キュー1件の全体リピートは state を変えず同一トラックを頭出し再生する
      // （trackKey 不変のため src 貼替が起きず、要素を直接再駆動する必要がある）
      if (repeatMode === 'one' || (repeatMode === 'all' && qsRef.current.queue.length === 1)) {
        el.currentTime = 0;
        void el.play();
        return;
      }
      setQs((s) => {
        // 欠番（指し先が見つからない項目）は飛ばす。全部欠番なら -1 が返って止まる
        const next = findPlayableIndex(s.queue, s.currentIndex + 1, 1);
        if (next < 0) {
          if (repeatMode !== 'all') return s;
          const head = findPlayableIndex(s.queue, 0, 1);
          // キュー全体リピート: 末尾で先頭へ戻って自動再生（今と同じ位置なら鳴らし直さない）
          if (head < 0 || head === s.currentIndex) return s;
          shouldPlayRef.current = true;
          return { ...s, currentIndex: head };
        }
        shouldPlayRef.current = true;
        return { ...s, currentIndex: next };
      });
    };

    const onError = () => {
      const item = currentItemRef.current;
      // 削除済み(404)かをサーバへ確認し、そうならその作品のトラックをキューから一掃する
      // （単一作品ならキューが空になりミニプレイヤーが自動終了する）。
      // 判定は非同期のため、下のスキップ処理は従来どおり先に走らせる。
      if (item) {
        void isAudioTrackGone(item).then((gone) => {
          if (gone) dropContents([item.contentId]);
        });
      }
      // 空キューの error は src 解除に伴うもの（再生できない曲があるわけではない）
      skipCurrent('このトラックはブラウザで再生できません');
    };

    const onPlaying = () => {
      failCountRef.current = 0;
    };

    const onAudioEnded = onEnded(a);
    a.addEventListener('ended', onAudioEnded);
    a.addEventListener('error', onError);
    a.addEventListener('playing', onPlaying);

    const v = videoElRef.current;
    // キュー由来のセッションでなければ動かさない（単発視聴の ended でキューが進むと、
    // 前に聴いていた列が勝手に再開する）
    const onVideoEnded = v
      ? () => {
          if (!videoQueueDrivenRef.current) return;
          if (currentItemRef.current?.kind !== 'video') return;
          onEnded(v)();
        }
      : null;
    if (v && onVideoEnded) v.addEventListener('ended', onVideoEnded);

    return () => {
      a.removeEventListener('ended', onAudioEnded);
      a.removeEventListener('error', onError);
      a.removeEventListener('playing', onPlaying);
      if (v && onVideoEnded) v.removeEventListener('ended', onVideoEnded);
    };
    // audioElRef / *Ref / setStartOpts / setTrackError は参照が安定しているため deps に含めない
    // （元の実装と同じ依存関係を維持する）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setQs, repeatMode, dropContents]);
}
