/**
 * open の間、ブラウザの戻る（iOS のスワイプ戻りを含む）でこのモーダルだけを閉じるフック。
 *
 * 利用元: UnifiedModal（closeOnBrowserBack）/ MasterFilterButton
 * 依存: src/utils/modalHistoryStack.ts（重なり・閉じて即開く・StrictMode はそちらで吸収する）
 *
 * viewer 系のモーダルは各フックがこれを直接呼ぶ。同じスタックに載るので、重ねて使っても上だけが閉じる
 */
import { useEffect, useRef } from 'react';
import { registerModal, unregisterModal } from '@/utils/modalHistoryStack';

export function useBrowserBackDismiss(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  // latest ref 同期（後続の open effect より先に宣言する）
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open) return;
    const entry = registerModal(() => closeRef.current());
    return () => unregisterModal(entry);
  }, [open]);
}
