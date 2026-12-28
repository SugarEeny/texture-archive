import { useState, useEffect } from 'react';

function isLandscape(): boolean {
  return window.matchMedia('(orientation: landscape)').matches;
}

/**
 * matchMedia('(orientation: landscape)') をリアクティブに購読し、
 * 横画面かどうかを返す。
 *
 * useTouchSurface と組み合わせて「スマホ横画面」を判定するために使う。
 */
export function useIsLandscape(): boolean {
  const [value, setValue] = useState(isLandscape);

  useEffect(() => {
    const mq = matchMedia('(orientation: landscape)');
    const update = (e: { matches: boolean }) => setValue(e.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return value;
}
