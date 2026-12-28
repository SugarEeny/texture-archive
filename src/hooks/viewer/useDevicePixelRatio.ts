/**
 * 責務: window.devicePixelRatio を監視し、変化（別モニタ移動・ブラウザズーム）があれば最新値を返す
 *
 * 利用元: useViewerOrchestrator
 * 依存: なし（標準 Web API のみ）
 *
 * 注意:
 *   - SSR / jsdom などで window が未定義・matchMedia が未実装の場合は 1 にフォールバック
 *   - MQL の change イベントで DPR が変わるたびに再購読し、常に現在値を維持する
 */
import { useState, useEffect } from 'react';

function getDpr(): number {
  if (typeof window === 'undefined') return 1;
  return window.devicePixelRatio ?? 1;
}

export function useDevicePixelRatio(): number {
  const [dpr, setDpr] = useState(getDpr);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const handleChange = () => setDpr(getDpr());
    const mql = window.matchMedia(`(resolution: ${dpr}dppx)`);
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, [dpr]);

  return dpr;
}
