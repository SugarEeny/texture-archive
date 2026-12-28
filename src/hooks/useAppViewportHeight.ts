/**
 * 責務: :root の CSS 変数 --app-height を画面の高さ（innerHeight）に追従させる。iOS だけは
 *        「キーボード収納後に innerHeight が縮んだまま固着する」バグ（iOS 26 WebKit）を避けるため、
 *        「観測した最大 innerHeight」を保つ。
 * 利用元: AppLayout（常設マウント）
 * 依存: window.innerHeight / window.visualViewport（不在時はフォールバック）/ isIosWebKit
 * 注意:
 *   - iOS では現在値ではなく「過去最大値（peak）」を使い、縮小状態でも真の全高を保持する。
 *     **iOS 以外で peak を使わない**: PC は窓を低くするのが普通の操作で、最大値を保つと
 *     画面の高さに合わせた枠（設定画面・一覧など）が窓の下へ突き抜ける。
 *   - orientationchange 時は peak をリセットして回転後の新しい寸法を取り直す。
 *   - fullscreenchange 時は peak の仕組み自体を一時的に迂回する。PC の Fullscreen API は
 *     ブラウザ chrome（タブ/アドレスバー）を隠すため innerHeight が一時的に増え、終了時に
 *     chrome が復帰して縮む。この復帰アニメーションは数百 ms かけて innerHeight を段階的に
 *     縮めていくことがあり、アニメーション中に発火する resize を「観測した最大値」として
 *     peak に取り込んでしまうと、アニメーション完了後の最終的な（本来正しい）小さい値が
 *     二度と反映されなくなる。アニメーションの所要時間は環境依存で決め打ちできないため、
 *     固定時間待つのではなく resize イベント自体をデバウンスする： fullscreenchange 後は
 *     resize が発火するたびに確定タイマーを延長し、resize が一定時間止まった時点
 *     （＝アニメーション終了とみなす）の innerHeight を、最大値比較を経由せず直接
 *     peak として確定する。
 *   - フォールバック既定値は :root { --app-height: 100dvh } (index.css) で担保。
 *   - iOS は orientationchange 直後、旧オリエンテーションの stale な innerWidth/Height を
 *     返すことがある。matchMedia の向きと不一致な読みは isOrientationConsistent で弾き、
 *     誤った軸の値が peak に混入するのを防ぐ（CSS 回転ボタンも --app-height を幅に使うため、
 *     ここが汚染されると回転後の fit 縮小に波及する）。
 */
import { useEffect, useRef } from 'react';
import { isIosWebKit } from '../utils/mediaVolumeSupport';

/** フルスクリーン chrome 復帰アニメーション中、resize がこの時間止まったら収束とみなす */
const FULLSCREEN_SETTLE_DEBOUNCE_MS = 150;

/** 観測した最大ビューポート高を返す（現在値が縮んでも全高を保持） */
export function nextPeakHeight(prevPeak: number, currentInnerH: number): number {
  return Math.max(prevPeak, currentInnerH);
}

/** :root に --app-height を px で適用（0以下は無視） */
export function applyAppHeight(px: number): void {
  if (px <= 0) return;
  document.documentElement.style.setProperty('--app-height', `${px}px`);
}

/**
 * matchMedia が判定した向き（isPortrait）と、実際に読んだ innerWidth/Height が示す向きが
 * 一致するか判定する。iOS の orientationchange 直後は一時的に不一致（stale 読み）が起こり得る。
 */
export function isOrientationConsistent(
  isPortrait: boolean,
  innerWidth: number,
  innerHeight: number
): boolean {
  const readingPortrait = innerHeight >= innerWidth;
  return isPortrait === readingPortrait;
}

/** CSS 変数 --app-height を画面の高さに追従させるフック（iOS は最大値を保つ） */
export function useAppViewportHeight(): void {
  const peakRef = useRef(0);

  useEffect(() => {
    const keepsPeak = isIosWebKit();

    function update() {
      const isPortrait = window.matchMedia('(orientation: portrait)').matches;
      if (!isOrientationConsistent(isPortrait, window.innerWidth, window.innerHeight)) return;
      peakRef.current = keepsPeak
        ? nextPeakHeight(peakRef.current, window.innerHeight)
        : window.innerHeight;
      applyAppHeight(peakRef.current);
    }

    function resetAndUpdate() {
      peakRef.current = 0;
      update();
    }

    // フルスクリーン chrome 復帰アニメーション中は resize のたびにこのタイマーを
    // 延長し、resize が止まった時点の innerHeight を最大値比較を経由せず直接確定する。
    let settling = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;

    function commitSettledHeight() {
      settling = false;
      const h = window.innerHeight;
      peakRef.current = h;
      applyAppHeight(h);
    }

    function armSettleTimer() {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(commitSettledHeight, FULLSCREEN_SETTLE_DEBOUNCE_MS);
    }

    function handleFullscreenChange() {
      settling = true;
      armSettleTimer();
    }

    function handleResize() {
      if (settling) {
        // 収束するまでは表示だけ暫定的に現在値へ追従させ、peak の確定は据え置く
        armSettleTimer();
        applyAppHeight(window.innerHeight);
        return;
      }
      update();
    }

    update();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleResize);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', resetAndUpdate);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      vv?.removeEventListener('resize', handleResize);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', resetAndUpdate);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      clearTimeout(settleTimer);
    };
  }, []);
}
