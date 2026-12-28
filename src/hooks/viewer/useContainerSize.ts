import { useState, useEffect, useRef, type RefObject } from 'react';

/**
 * 責務: RefObject が指す要素のサイズを監視し、コンテナの w/h を返す。
 *        要素が後からマウント（null → div）されても再計測に追従する。
 *
 * 利用元: useViewerOrchestrator（canvasRef）/ ViewerVerticalScroll（outerRef）
 * 依存: ResizeObserver / orientationchange / visualViewport.resize
 *
 * 注意:
 *   - effect を毎レンダー実行し、ref.current の変化を同一性比較（===）で検出する。
 *     変化がない場合は早期 return するため実コストはほぼゼロ。
 *   - 縦スクロール中は canvasRef.current が null になる。横モードへ切替えて
 *     ViewerCanvas がマウントされた直後のレンダーで新要素を検出し再計測する。
 *   - setSize は値が変わらない場合に更新を省略し、不要な再レンダーを防ぐ。
 *   - iOS standalone: 回転時に ResizeObserver が発火しない場合がある。
 *     orientationchange / resize / visualViewport.resize を購読し、SETTLE_DELAYS_MS の
 *     複数タイミングで再計測する（--app-height 等レイアウトの最終確定が遅れても取りこぼさない）。
 */
const SETTLE_DELAYS_MS = [0, 120, 300, 500];

export function useContainerSize(
  ref: RefObject<HTMLElement | null>,
  remeasureKey?: unknown
): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const observedRef = useRef<HTMLElement | null>(null);
  const obsRef = useRef<ResizeObserver | null>(null);
  const remeasureKeyRef = useRef(remeasureKey);

  // 毎レンダーで ref.current / remeasureKey の変化を検出し、変わっていたら observe し直す
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current;
    const keyChanged = remeasureKey !== remeasureKeyRef.current;
    remeasureKeyRef.current = remeasureKey;
    if (el === observedRef.current && !keyChanged) return; // 観測対象・キーが変わっていなければ何もしない
    observedRef.current = el;
    obsRef.current?.disconnect();
    if (!el) return; // null 化時は直前の値を保持（縦モードでは未使用 / 復帰時の点滅防止）
    const obs = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((p) => (p.w === width && p.h === height ? p : { w: width, h: height }));
    });
    obs.observe(el);
    obsRef.current = obs;
    const w = el.clientWidth;
    const h = el.clientHeight;
    setSize((p) => (p.w === w && p.h === h ? p : { w, h }));
  });

  // アンマウント時に ResizeObserver を切断
  useEffect(() => () => obsRef.current?.disconnect(), []);

  // iOS standalone: 回転時に ResizeObserver が発火しないケースの保険。
  // orientationchange / resize / visualViewport.resize の後、複数回の遅延計測（settle）で
  // レイアウト最終確定（--app-height 反映等）を取りこぼさず捕捉する。
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const remeasure = () => {
      const el = observedRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize((p) => (p.w === w && p.h === h ? p : { w, h }));
    };
    const settle = () => {
      SETTLE_DELAYS_MS.forEach((ms) => timers.push(setTimeout(remeasure, ms)));
    };
    window.addEventListener('orientationchange', settle);
    window.addEventListener('resize', settle);
    window.visualViewport?.addEventListener('resize', settle);
    return () => {
      window.removeEventListener('orientationchange', settle);
      window.removeEventListener('resize', settle);
      window.visualViewport?.removeEventListener('resize', settle);
      timers.forEach(clearTimeout);
    };
  }, []);

  return size;
}
