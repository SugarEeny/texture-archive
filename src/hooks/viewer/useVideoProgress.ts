import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { api } from '../../services/api';
import { invalidateCache } from '../useContentsCache';
import { isProgressWriteSuppressed } from '../../utils/bookmarkListProgressSuppression';
import { readMediaTime, seekMediaTime } from '../../utils/mediaClock';

const SAVE_INTERVAL_MS = 5000;

/**
 * 責務: 再生位置(ms)をサーバに保存し、次回はその位置から再開する。
 * 利用元: VideoViewerBody / PersistentAudioProvider（<audio> にも流用）
 * 依存: api.getVideoProgress / api.putVideoProgress（ContentProgress.position=ms、メディア非依存）/
 *       utils/mediaClock（再生位置の読み書きは要素の currentTime ではなく原本の時刻を通す。
 *       MSE の継ぎ目なしループ中は currentTime が周回ごとに伸びるため。登録無しなら素通し）
 * 注意: 初回 loadedmetadata で一度だけシーク。pause/timeupdate/アンマウント/
 *       visibilitychange(hidden)/pagehide 時に保存。連続再生中で「視聴位置を保存しない」設定なら保存しない。保存成功で invalidateCache()
 *       を呼び一覧キャッシュを破棄→戻った直後に最新進捗が反映される（useViewerProgress 準拠）。
 *       useVideoPlayback の src 切離し後に currentTime が 0 にリセットされても
 *       lastPosRef（直近の有効位置 ms）を使うことで 0 上書きを防ぐ。
 *       離脱系（visibilitychange/pagehide）は keepalive:true 付き PUT で確実に送信する。
 *       startAtMs 指定時はサーバ自動再開より優先（?t= クエリからカード seek で使用）。
 *       startAtMs=0 はサーバ取得せず頭出しシークする（再生中の同一トラックへの
 *       長押し「最初から再生」で currentTime を 0 に戻すため。新規ロード時は実質 no-op）。
 *       fileIndex: 複数ファイル動画の対象ファイル（既定0）。getVideoProgress/putVideoProgress に渡す。
 *       contentId=0 はセッションなし（PersistentVideoContext 未使用時）の番兵値で、
 *       取得/保存を行わない。直前セッションの保存はそのセッションのクリーンアップで完了済み。
 *       resumedRef/lastPosRef は本フック自体が PersistentVideoContext 内で永続化され
 *       複数セッションをまたいで使い回されるため、新セッション開始（この effect の
 *       再実行）のたびに両方リセットする（resumedRef が固定されたままだと2本目以降の
 *       動画で resume シークが二度と働かなくなる）。
 *       別トラックへの切替時（lastTrackKeyRef で判定）は v.readyState を信用せず
 *       必ず新トラックの loadedmetadata を待つ。旧トラック再生中の readyState は
 *       新トラックの読込状況を反映していないため、即時シークすると旧トラックへの
 *       無意味な操作になった上で以後の loadedmetadata 待ちが失われ、新トラックが
 *       先頭から再生される（実ブラウザのみで再現、jsdom は src 差替時に readyState
 *       を自動リセットしないため検出できない）。同一トラック内の再シーク（長押し
 *       シーク等）は readyState を信用し即時反映する。
 */
export function useVideoProgress(
  videoRef: RefObject<HTMLMediaElement | null>,
  contentId: number,
  skipResume = false,
  startAtMs?: number,
  fileIndex = 0
): void {
  const resumedRef = useRef(false);
  // 直近の有効再生位置(ms)。teardown 時に currentTime が 0 になっても参照できる。
  const lastPosRef = useRef(0);
  // 直前に effect が実行された際のトラック識別子。初回呼び出し(null)は
  // 「同一トラック」扱いにして既存の即時 readyState 判定を維持する
  const lastTrackKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !contentId) return;
    const trackKey = `${contentId}:${fileIndex}`;
    // 直前と異なるトラックへの切替か。旧トラックの readyState は新トラックの
    // 読み込み状況を反映しているとは限らないため、切替時は信用せず必ず
    // loadedmetadata を待つ（同一トラック内の再シークだけ即時反映する）。
    const isNewTrack = lastTrackKeyRef.current !== null && lastTrackKeyRef.current !== trackKey;
    lastTrackKeyRef.current = trackKey;
    lastPosRef.current = 0; // コンテンツ切替時はリセット
    resumedRef.current = false; // 新セッションでは resume シークを再度許可する
    let lastSave = 0;
    // loadedmetadata 発火前に effect が再実行された場合、cleanup で確実に
    // 解除するため保持する（連続トラック切替時の古いリスナー残留防止）
    let pendingApply: (() => void) | null = null;

    // currentTime > 0 ならそれを、0 にリセット済みなら lastPosRef を使う
    const currentMs = () => {
      const ct = readMediaTime(v);
      return ct > 0 ? Math.round(ct * 1000) : lastPosRef.current;
    };

    // pos=0 は保存しない（既存進捗の 0 上書きを防止）。保存成功で一覧キャッシュを無効化。
    const save = (keepalive = false) => {
      const pos = currentMs();
      if (pos <= 0 || isProgressWriteSuppressed()) return;
      api
        .putVideoProgress(contentId, pos, { fileIndex, keepalive })
        .then(() => invalidateCache())
        .catch(() => {});
    };

    // ms 位置に一度だけシーク（loadedmetadata 待ちを含む）。
    // allowZero: 明示指定（?t=0 / 長押し頭出し）では 0 へのシークも実行する。
    // 再生中の同一トラックでは currentTime を先頭へ戻す必要がある（新規ロード時は実質 no-op）
    const seekTo = (ms: number, allowZero = false) => {
      if (ms < 0 || (ms === 0 && !allowZero) || resumedRef.current) return;
      const apply = () => {
        seekMediaTime(v, ms / 1000);
        lastPosRef.current = ms;
        resumedRef.current = true;
        v.removeEventListener('loadedmetadata', apply);
        pendingApply = null;
      };
      if (!isNewTrack && v.readyState >= 1) apply();
      else {
        pendingApply = apply;
        v.addEventListener('loadedmetadata', apply);
      }
    };

    if (startAtMs != null) {
      // 明示位置 (?t=<ms>) 指定: サーバ取得しない。0 も頭出しとして明示シークする
      seekTo(startAtMs, true);
    } else if (!skipResume) {
      api
        .getVideoProgress(contentId, fileIndex)
        .then(({ position }) => seekTo(position))
        .catch(() => {});
    }

    const onPause = () => save(false);
    const onTime = () => {
      // 有効な再生位置を常に追跡（teardown 時の 0 上書き防止用）
      const ct = readMediaTime(v);
      if (ct > 0) lastPosRef.current = Math.round(ct * 1000);
      const now = Date.now();
      if (now - lastSave > SAVE_INTERVAL_MS) {
        lastSave = now;
        save(false);
      }
    };
    // タブ非表示・スリープ時: ページ離脱前に確実に保存（keepalive で送信を保証）
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save(true);
    };
    const onPageHide = () => save(true);

    v.addEventListener('pause', onPause);
    v.addEventListener('timeupdate', onTime);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      v.removeEventListener('pause', onPause);
      v.removeEventListener('timeupdate', onTime);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      if (pendingApply) v.removeEventListener('loadedmetadata', pendingApply);
      // アンマウント時（戻るボタン等）: currentTime が 0 にリセット済みでも lastPosRef で保存
      save(false);
    };
  }, [videoRef, contentId, skipResume, startAtMs, fileIndex]);
}
