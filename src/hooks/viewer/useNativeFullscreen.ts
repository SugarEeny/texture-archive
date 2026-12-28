/**
 * 責務: ネイティブ Fullscreen API のトグルと現在状態の購読。
 * 利用元: DocumentViewerBody（文章ビューアーの下部バークラスタ）
 * 依存: utils/fullscreen.canUseNativeFullscreen / document.fullscreenchange
 * 注意: iOS Safari は非 video 要素の requestFullscreen を実装しないため supported=false になる。
 *       呼び出し側はボタン自体を非表示にすること（画像ビューアーの showFullscreen と同じ方針）。
 *       supported は実行環境で不変のためマウント時に1回だけ判定する。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { canUseNativeFullscreen } from '../../utils/fullscreen';

export interface NativeFullscreenApi {
  supported: boolean;
  isFullscreen: boolean;
  toggle: () => void;
}

export function useNativeFullscreen(): NativeFullscreenApi {
  const supported = useMemo(() => canUseNativeFullscreen(), []);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = useCallback(() => {
    if (!canUseNativeFullscreen()) return;
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  }, []);

  return { supported, isFullscreen, toggle };
}
