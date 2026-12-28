/**
 * 責務: ビューアー離脱時の navigate 判定のみを担う。通常遷移（idx>0）なら navigate(-1)、
 *       直リンク（idx=0）なら fallbackPath へ遷移してアプリ外へ抜けないようにする。
 * 利用元: useViewerExitGuard（popstate 番兵付きの離脱） / ViewerErrorScreen（番兵なしの離脱）
 * 依存: useNavigate (react-router-dom) / window.history.state.idx
 * 注意:
 *   - ブラウザ戻るボタンへの介入（popstate 番兵）は含まない。戻る対策も必要な場合は
 *     useViewerExitGuard を使う（エラー画面のように orchestrator が既に番兵を張っている
 *     階層で二重購読になるのを避けるため、判定だけを切り出している）。
 *   - onLeave は ref 経由で読むため、その identity が変わっても返り値の参照は安定する
 *     （useVideoKeyboard 等の再購読を避ける）。
 *   - SSR 安全のため window 参照は返り値の呼び出し時のみ（レンダー中には読まない）。
 */
import { useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

export function useViewerClose(fallbackPath: string, onLeave?: () => void): () => void {
  const navigate = useNavigate();
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  return useCallback(() => {
    onLeaveRef.current?.();
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(fallbackPath);
  }, [navigate, fallbackPath]);
}
