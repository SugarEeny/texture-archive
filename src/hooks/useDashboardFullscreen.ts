import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { canUseNativeFullscreen } from '../utils/fullscreen';
import { logger } from '../utils/logger';

const MOD = 'useDashboardFullscreen';

export interface UseDashboardFullscreenResult {
  isFullscreen: boolean;
  /** Fullscreen API が使えない環境では false。ボタンを出すかの判断に使う */
  isSupported: boolean;
  enter: () => Promise<void>;
  exit: () => Promise<void>;
  /** 画面が消えないようにできているか。Wake Lock 非対応環境では常に false */
  isAwake: boolean;
}

/**
 * lib.dom は `navigator.wakeLock` を必須プロパティとして宣言しているが、実行時には
 * 存在しない環境がある（Safari 16.3 以下 / http などの非セキュアコンテキスト）。
 * 型を信じると undefined へのアクセスで落ちるので、`in` と関数チェックで実在を確かめる。
 */
function getWakeLock(): WakeLock | null {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null;
  const wakeLock: WakeLock | undefined = navigator.wakeLock;
  return typeof wakeLock?.request === 'function' ? wakeLock : null;
}

/**
 * ダッシュボードを「フォトフレーム」として使うための全画面表示 + スリープ防止。
 *
 * - 全画面: `targetRef` の要素だけを Fullscreen API で表示する。ヘッダー / サイドバーは
 *   ブラウザが自動的に画面外へ追いやるので、CSS で隠す必要はない
 * - 状態は必ず `fullscreenchange` から取る。Esc や OS のジェスチャで抜けたときは
 *   enter/exit を通らないため、自前の state だけで持つと必ず実態とずれる
 * - スリープ防止は全画面の間だけ。Wake Lock が使えない環境でも全画面は成立させる
 */
export function useDashboardFullscreen(
  targetRef: RefObject<HTMLElement | null>
): UseDashboardFullscreenResult {
  // 対応可否は実行環境で不変なのでマウント時に1回だけ判定する
  const isSupported = useMemo(() => canUseNativeFullscreen(), []);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isAwake, setIsAwake] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    const sync = () => {
      const target = targetRef.current;
      const current = document.fullscreenElement;
      // 一致ではなく包含で見る: ウィジェット内の <video> が自前で全画面に入ると
      // fullscreenElement がそちらへ差し替わる（全画面要素はスタック）。一致判定だと
      // そこで復帰ボタンや余白の詰めが一瞬戻ってしまう
      setIsFullscreen(current !== null && target !== null && target.contains(current));
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [targetRef]);

  const enter = useCallback(async () => {
    const target = targetRef.current;
    if (!target || typeof target.requestFullscreen !== 'function') return;
    try {
      await target.requestFullscreen();
    } catch (err) {
      // ユーザー操作起点でないなど、拒否されても表示は今のまま続けられるので握る
      logger.warn(MOD, '全画面表示に入れませんでした', { error: String(err) });
    }
  }, [targetRef]);

  const exit = useCallback(async () => {
    if (!document.fullscreenElement || typeof document.exitFullscreen !== 'function') return;
    try {
      await document.exitFullscreen();
    } catch (err) {
      logger.warn(MOD, '全画面表示から抜けられませんでした', { error: String(err) });
    }
  }, []);

  // 全画面の間だけ Screen Wake Lock を保持する。
  // 取得も解放も非同期なので、effect の後片付けとレースしないよう disposed で見張る
  useEffect(() => {
    if (!isFullscreen) return;
    const wakeLock = getWakeLock();
    if (!wakeLock) return; // 非対応環境。全画面自体は動かし、isAwake は false のままにする

    let disposed = false;
    const onSentinelRelease = () => setIsAwake(false);

    const acquire = async () => {
      const held = sentinelRef.current;
      if (held && !held.released) return; // まだ生きているので取り直さない
      try {
        const sentinel = await wakeLock.request('screen');
        if (disposed) {
          await sentinel.release();
          return;
        }
        sentinel.addEventListener('release', onSentinelRelease);
        sentinelRef.current = sentinel;
        setIsAwake(true);
      } catch (err) {
        // 低バッテリー時などに拒否される。全画面表示まで巻き込んで壊さない
        logger.warn(MOD, 'スリープ防止を有効にできませんでした', { error: String(err) });
        setIsAwake(false);
      }
    };

    // タブが背面に回るとブラウザが Wake Lock を勝手に解放する。可視に戻ったときに
    // 取り直さないと、一度離席しただけで以後ずっと画面が消えるようになる
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      const held = sentinelRef.current;
      sentinelRef.current = null;
      setIsAwake(false);
      if (!held || held.released) return;
      // 自分で解放するぶんには release イベントで状態を触らせない（購読解除が先）
      held.removeEventListener('release', onSentinelRelease);
      void held
        .release()
        .catch((err: unknown) =>
          logger.warn(MOD, 'スリープ防止の解除に失敗しました', { error: String(err) })
        );
    };
  }, [isFullscreen]);

  return { isFullscreen, isSupported, enter, exit, isAwake };
}
