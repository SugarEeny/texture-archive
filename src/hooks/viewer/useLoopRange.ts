/**
 * 責務: 動画・音声ビューアーの A-B 区間リピートを実行する。再生位置を監視して B を
 *       越えた瞬間に A へ巻き戻し、A-B ボタン / 端の微調整 / 範囲しおりからの開始の
 *       操作 API を提供する。
 * 利用元: useVideoLoopWiring（動画）/ 音声オーケストレータ
 * 依存: src/utils/loopRange.ts の純粋関数（状態遷移・「B を越えた瞬間」判定・ラベル生成）/
 *       HTMLMediaElement のイベント（timeupdate・seeking・ended）/ document.visibilitychange /
 *       utils/mediaClock（再生位置は原本の時刻で読む。MSE の継ぎ目なしループ中は要素の
 *       currentTime が周回ごとに伸びるため。登録無しなら素通しで <audio> は変わらない）
 * 注意: 監視は `timeupdate` を土台にし、前面かつ再生中の間だけ rAF を重ねる。`timeupdate` は
 *       メディア要素のイベントなので背面タブでも発火し続け、音声を背面で聴く用途が生きる。
 *       `requestVideoFrameCallback` は使わない（`<audio>` に無い / Firefox 非対応 / 背面で
 *       止まる）。再生位置は毎回 `readMediaTime(mediaRef.current)` で要素から直接読む（`playing` や
 *       props 経由の値ではなく要素そのものを読む。画質切替中は表示用の値が凍ることがある
 *       ため）。`resetKey` が変わったら `LOOP_OFF` に戻すが、これは
 *       `useEffect` 内の同期 setState（react-hooks/set-state-in-effect に抵触）ではなく、
 *       「render 中に前回値と比較して調整する」React 公式パターンで表現する
 *       （`CardThumbnail.tsx` と同型。docs/lessons.md 参照）。
 *       suspendRewind の間（MSE の継ぎ目なしループ中）は巻き戻しをせず、周回は呼び出し側が
 *       noteWrap で count へ足す。suspendRewind は ref に写して読む（購読を張り直さない）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  LOOP_OFF,
  crossedLoopEnd,
  loopFromBookmark,
  markLoopPoint,
  nudgeLoopEdge,
  type LoopRange
} from '../../utils/loopRange';
import { readMediaTime } from '../../utils/mediaClock';

export interface UseLoopRangeArgs {
  /** 監視対象。<video> / <audio> のどちらも来る */
  mediaRef: RefObject<HTMLMediaElement | null>;
  /** 巻き戻しに使う。controller の seek（楽観更新つき）を渡す想定 */
  seek: (t: number) => void;
  /** 再生中か。rAF を張るかの判断に使う */
  playing: boolean;
  /** 尺（秒）。0 / NaN もあり得る */
  duration: number;
  /** 微調整の刻み（秒）。動画 = 1 コマ、音声 = 0.1 */
  step: number;
  /** これが変わったらループを解除する。`${contentId}:${fileIndex}` を想定 */
  resetKey: string;
  /**
   * true の間は「B を越えた瞬間」の巻き戻し（timeupdate / rAF / ended）をしない。
   * MSE の継ぎ目なしループ中は要素自体が区間を繰り返すので、巻き戻すと周回の頭へ飛ぶ
   */
  suspendRewind?: boolean;
}

export interface UseLoopRangeResult {
  range: LoopRange;
  /** A-B ボタン。現在の再生位置で markLoopPoint する */
  toggle: () => void;
  /** 保存済みの範囲しおりからループを張る（ms） */
  startFromBookmark: (startMs: number, endMs: number) => void;
  nudge: (edge: 'a' | 'b', dir: -1 | 1) => void;
  clear: () => void;
  /** 巻き戻しを自分でしない間（suspendRewind）に、1 周したことを count へ足す */
  noteWrap: () => void;
}

export function useLoopRange(args: UseLoopRangeArgs): UseLoopRangeResult {
  const { mediaRef, seek, playing, duration, step, resetKey, suspendRewind = false } = args;
  const suspendRef = useRef(suspendRewind);
  suspendRef.current = suspendRewind;

  // range の最新値を同期的に参照するための鏡。イベントハンドラ内で毎回 state を
  // 再購読しなくて済むよう、setRange の度に state と同時に書き込む（refs はここでのみ
  // 使い、戻り値には含めない）。
  const rangeRef = useRef<LoopRange>(LOOP_OFF);
  const [range, setRangeState] = useState<LoopRange>(LOOP_OFF);
  const setRange = useCallback((next: LoopRange) => {
    rangeRef.current = next;
    setRangeState(next);
  }, []);

  // 直前にチェックした再生位置（秒）。crossedLoopEnd の prev に使う。
  const prevRef = useRef(0);

  // resetKey が変わったらループを解除する。「render 中に前回値と比較して調整する」パターン。
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setRange(LOOP_OFF);
  }

  // 巻き戻し判定の本体。timeupdate と rAF の両方から同じものを呼ぶ。
  // 巻き戻した直後は prevRef に a を入れる（次サンプルの誤発火防止）。
  const doCheck = useCallback(
    (cur: number) => {
      const r = rangeRef.current;
      if (
        !suspendRef.current &&
        r.phase === 'looping' &&
        r.a != null &&
        crossedLoopEnd(prevRef.current, cur, r.b)
      ) {
        seek(r.a);
        prevRef.current = r.a;
        setRange({ ...r, count: r.count + 1 });
        return;
      }
      prevRef.current = cur;
    },
    [seek, setRange]
  );

  // timeupdate / seeking / ended の購読。playing / 前面背面に関わらず常時購読する。
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;

    const onTimeUpdate = () => doCheck(readMediaTime(el));
    // ユーザーが B より後ろへ明示シークしたとき、次の timeupdate で
    // 「越えた瞬間」と誤判定させないよう prevRef を先に更新しておく
    const onSeeking = () => {
      prevRef.current = readMediaTime(el);
    };
    // B がほぼ尺末端だと timeupdate より先に ended が来て巻き戻しを取りこぼすため、
    // ループ中は ended でも a へ戻して再生を続ける
    const onEnded = () => {
      const r = rangeRef.current;
      if (suspendRef.current || r.phase !== 'looping' || r.a == null) return;
      seek(r.a);
      prevRef.current = r.a;
      setRange({ ...r, count: r.count + 1 });
      el.play()?.catch(() => {});
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('seeking', onSeeking);
    el.addEventListener('ended', onEnded);
    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('seeking', onSeeking);
      el.removeEventListener('ended', onEnded);
    };
  }, [mediaRef, seek, setRange, doCheck]);

  // document.hidden の変化を state に写す（rAF effect の再評価トリガー用）。
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // rAF は前面かつ再生中かつ looping の間だけ張る。背面/一時停止/非 looping では
  // timeupdate だけに任せる（機能は落ちない）。
  useEffect(() => {
    if (range.phase !== 'looping' || !playing || !visible) return;
    const el = mediaRef.current;
    if (!el) return;
    let frame = requestAnimationFrame(function tick() {
      doCheck(readMediaTime(el));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [range.phase, playing, visible, mediaRef, doCheck]);

  /**
   * 区間を張る。looping が確定したら A から再生し直す。
   * B を打った瞬間の再生位置は区間の終端そのものなので、そのままだと
   * 「越えた瞬間」（prev < b）が成立せず、**その周だけ B を越えて末尾まで走る**
   * （実機で確認。ended が拾うので壊れはしないが、区間の外が一度再生される）。
   */
  const applyRange = useCallback(
    (next: LoopRange) => {
      setRange(next);
      if (next.phase === 'looping' && next.a != null) {
        seek(next.a);
        prevRef.current = next.a;
      }
    },
    [seek, setRange]
  );

  const toggle = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    applyRange(markLoopPoint(rangeRef.current, readMediaTime(el), duration));
  }, [mediaRef, duration, applyRange]);

  const startFromBookmark = useCallback(
    (startMs: number, endMs: number) => {
      applyRange(loopFromBookmark(startMs, endMs, duration));
    },
    [duration, applyRange]
  );

  const nudge = useCallback(
    (edge: 'a' | 'b', dir: -1 | 1) => {
      setRange(nudgeLoopEdge(rangeRef.current, edge, dir, step, duration));
    },
    [step, duration, setRange]
  );

  const clear = useCallback(() => setRange(LOOP_OFF), [setRange]);

  const noteWrap = useCallback(() => {
    const r = rangeRef.current;
    if (r.phase === 'looping') setRange({ ...r, count: r.count + 1 });
  }, [setRange]);

  return { range, toggle, startFromBookmark, nudge, clear, noteWrap };
}
