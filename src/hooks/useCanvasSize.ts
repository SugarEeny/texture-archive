/**
 * 責務: 要素の CSS 幅・高さと devicePixelRatio を返す（canvas の解像度合わせ用）。
 * 利用元: 波形の canvas（ミニマップ・拡大波形）
 * 依存: ResizeObserver（jsdom には無いので存在チェックし、無ければ初回の実寸だけ）
 * 注意: 寸法は transform を含まない clientWidth / clientHeight で測る（measure の説明）
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

export interface CanvasSize {
  width: number;
  height: number;
  dpr: number;
}

/**
 * レイアウトの寸法（clientWidth / clientHeight）を優先する。getBoundingClientRect は祖先の
 * transform を含むので、モーダルの開くアニメーション（zoom-in-95）の途中で測ると縮んだ幅になり、
 * ResizeObserver は transform の変化では呼ばれないため縮んだまま描き続けてしまう。
 * jsdom では clientWidth が 0 なので、そのときだけ getBoundingClientRect に落とす。
 */
function measure(el: HTMLElement): CanvasSize {
  let width = el.clientWidth;
  let height = el.clientHeight;
  if (width === 0 && height === 0) {
    const rect = el.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
  }
  return {
    width: Math.floor(width),
    height: Math.floor(height),
    dpr: window.devicePixelRatio || 1
  };
}

export function useCanvasSize<T extends HTMLElement>(): {
  ref: RefObject<T | null>;
  size: CanvasSize;
} {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<CanvasSize>({ width: 0, height: 0, dpr: 1 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = measure(el);
      setSize((prev) =>
        prev.width === next.width && prev.height === next.height && prev.dpr === next.dpr
          ? prev
          : next
      );
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, size };
}
