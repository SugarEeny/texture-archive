/**
 * 責務: 要素の文字が枠からはみ出しているか（scrollWidth > clientWidth）と、はみ出し量を測る
 * 利用元: MarqueeText
 * 依存: ResizeObserver（存在チェックあり。無ければ初回と text 変更時だけ測る）
 * 注意: 測る要素は常に truncate 等で幅が枠に従う要素にする（流す写しは別の要素に置き、測定に混ぜない）
 */
import { useLayoutEffect, useState, type RefObject } from 'react';

export interface TextOverflow {
  overflowing: boolean;
  /** はみ出している量（px）。収まっていれば 0 */
  distance: number;
  /** 文字の全幅（px） */
  scrollWidth: number;
}

const NONE: TextOverflow = { overflowing: false, distance: 0, scrollWidth: 0 };

function measure(el: HTMLElement): TextOverflow {
  const { scrollWidth, clientWidth } = el;
  return scrollWidth > clientWidth
    ? { overflowing: true, distance: scrollWidth - clientWidth, scrollWidth }
    : { overflowing: false, distance: 0, scrollWidth };
}

function same(a: TextOverflow, b: TextOverflow): boolean {
  return (
    a.overflowing === b.overflowing && a.distance === b.distance && a.scrollWidth === b.scrollWidth
  );
}

export function useTextOverflow(ref: RefObject<HTMLElement | null>, text: string): TextOverflow {
  const [state, setState] = useState<TextOverflow>(NONE);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = measure(el);
      setState((prev) => (same(prev, next) ? prev : next));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, text]);

  return state;
}
