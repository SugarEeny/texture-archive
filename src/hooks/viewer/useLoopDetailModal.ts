/**
 * 責務: 区間の詳細調整モーダルの開閉状態だけを持つ
 * 利用元: 動画・音声ビューアーの区間リピート行（「詳細調整」ボタン）
 * 依存: なし
 * 注意:
 *   - 戻る操作での閉じ方は持たない。ビューアーは ModalBrowserBackDefaultContext で既定 OFF なので、
 *     LoopDetailModal が UnifiedModal / ViewerBookmarkSheet へ closeOnBrowserBack を明示して渡す
 *   - 下書き（A/B）は持たない。モーダルの中身は開くたびに作り直され、useLoopDetailDraft が開いた時点の区間から始める
 */
import { useState } from 'react';

export function useLoopDetailModal() {
  const [open, setOpen] = useState(false);
  return { open, openDetail: () => setOpen(true), close: () => setOpen(false) };
}
