import { useCallback, useState } from 'react';
import { useAddPageReset } from '../../contexts/AddPageResetContext';

/**
 * 追加ページの「すべてクリア」の配線。未入力ならボタンは無効、入力ありなら確認を開き、
 * 確定で AddPageResetBoundary の reset（ページの作り直し）を呼ぶ。
 * Boundary の外（reset が無い）では onClearAll を undefined にしてボタンを出さない
 */
export function useClearAllWiring(isDirty: boolean) {
  const reset = useAddPageReset();
  const [open, setOpen] = useState(false);
  const onClearAll = useCallback(() => setOpen(true), []);
  const onCancel = useCallback(() => setOpen(false), []);
  const onConfirm = useCallback(() => {
    setOpen(false);
    reset?.();
  }, [reset]);
  return {
    onClearAll: reset ? onClearAll : undefined,
    clearAllDisabled: !isDirty,
    dialogProps: { open, onConfirm, onCancel }
  };
}
