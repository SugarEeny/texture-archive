/**
 * 責務: 動画・音声の視聴を計測し useViewSession へ渡す。再生状態（アクティブ判定）と
 *       作品尺の進み（contentMs）の2つを、メディア要素のイベントから作る。
 * 利用元: PersistentVideoProvider / PersistentAudioProvider
 * 依存: useViewSession / HTMLMediaElement のイベント（play・playing・pause・ended・seeked・timeupdate）/
 *       utils/mediaClock（位置は原本の時刻で読む。MSE の継ぎ目なしループで要素の時刻が伸びても
 *       周回の巻き戻りを視聴量にしないため。登録無しなら素通し）
 * 注意:
 *   - **再生状態が一次情報源。`visibilityState === 'hidden'` では止めない**。PiP はビューアー外で
 *     再生を続ける唯一の設計上の経路で、別タブで作業している間は必ず hidden になる。
 *     hidden で打ち切ると動画の主要な視聴形態が丸ごと 0 になる（音声のバックグラウンド再生も同じ）
 *   - 再生中かは要素の `paused` を毎回読むのではなく **イベントで追う**。購読開始時だけ
 *     `!paused && !ended` で初期化する（前トラックの状態を引きずらないため）
 *   - **timeupdate の差分は正かつ想定間隔以内のときだけ積む**。画質切替は
 *     `removeAttribute('src')` + `load()` で currentTime が一旦 0 に落ちてから seek し直すため、
 *     大きな負→正の往復を拾う（useVideoProgress の lastPosRef と同じ防御）。
 *     seeked では加算せず基準位置だけ更新する（10秒スキップ等を視聴時間に化けさせない）
 *   - **session オブジェクト由来の値を useViewSession へ渡さない**。PersistentVideoProvider の
 *     changeQuality は `setSession((s) => ({ ...s, quality }))` で参照ごと差し替えるため、
 *     quality / version 等を渡すと画質切替のたびにセッションが分裂し、1本の視聴が複数行になる。
 *     渡すのは contentId / fileIndex だけで、購読 effect の依存もこの2つに限る
 *   - 送る値は整数ミリ秒にする（サーバの受け口が int のみで、小数は 400 になる）
 */
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useViewSession } from './useViewSession';
import { readMediaTime } from '../../utils/mediaClock';

/**
 * timeupdate 1回で積める作品尺の上限。timeupdate は通常 250ms 間隔だが、裏に回ると
 * 大きく間引かれるため（PiP 視聴を取りこぼさないよう）2倍速でも足りる余裕を持たせる。
 * これを超える進みはシーク・画質切替の復帰であって視聴ではない。
 */
const MAX_TIMEUPDATE_STEP_MS = 10_000;

export interface UseMediaViewSessionParams {
  mediaRef: RefObject<HTMLMediaElement | null>;
  /** 0 は「セッションなし」の番兵（Provider がセッションを持たない間） */
  contentId: number;
  /** 複数ファイル動画のファイル / アルバムのトラック。変わればセッションも分かれる */
  fileIndex?: number;
  /** 設定で記録を切っている場合は false */
  enabled?: boolean;
}

export function useMediaViewSession(params: UseMediaViewSessionParams): void {
  const { mediaRef, contentId, fileIndex = 0, enabled } = params;
  const [playing, setPlaying] = useState(false);

  const session = useViewSession({
    contentId,
    fileIndex,
    unitKind: 'ms',
    isPlaying: playing,
    ...(enabled !== undefined ? { enabled } : {})
  });
  // useViewSession の戻り値は毎レンダー新しいオブジェクトなので、購読 effect の依存には入れない
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !contentId) return;
    // 直前の再生位置(ms)。src 差替やシークで飛んだ分を視聴として積まないための基準
    let lastMs = Math.round(readMediaTime(el) * 1000);
    // 購読開始時の実状態に合わせる（別トラックへ切り替わった時に前の再生状態を残さない）
    setPlaying(!el.paused && !el.ended);

    const onPlay = () => setPlaying(true);
    const onStop = () => setPlaying(false);
    const onSeeked = () => {
      lastMs = Math.round(readMediaTime(el) * 1000);
    };
    const onTime = () => {
      const posMs = Math.round(readMediaTime(el) * 1000);
      const delta = posMs - lastMs;
      lastMs = posMs;
      sessionRef.current.setPos(posMs);
      if (delta > 0 && delta <= MAX_TIMEUPDATE_STEP_MS) sessionRef.current.addContentMs(delta);
    };

    el.addEventListener('play', onPlay);
    el.addEventListener('playing', onPlay);
    el.addEventListener('pause', onStop);
    el.addEventListener('ended', onStop);
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('timeupdate', onTime);
    return () => {
      el.removeEventListener('play', onPlay);
      el.removeEventListener('playing', onPlay);
      el.removeEventListener('pause', onStop);
      el.removeEventListener('ended', onStop);
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('timeupdate', onTime);
    };
  }, [mediaRef, contentId, fileIndex]);
}
