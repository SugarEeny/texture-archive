/**
 * 責務: 文章ビューアーのフローティングバー表示状態（初期非表示、中央タップ等でトグル）。
 * 利用元: useDocumentViewerOrchestrator
 * 依存: なし
 * 注意: 初期は非表示（読書に集中）。ページ送り操作では変化させない。
 */
import { useState } from 'react';

export function useBarVisibility() {
  const [visible, setVisible] = useState(false);
  return {
    visible,
    toggle: () => setVisible((v) => !v),
    show: () => setVisible(true),
    hide: () => setVisible(false)
  };
}
