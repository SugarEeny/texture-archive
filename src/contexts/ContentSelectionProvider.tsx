import { useRef, ReactNode } from 'react';
import { useContentSelection } from '../hooks/useContentSelection';
import { ContentSelectionContext } from './ContentSelectionContext';
import type { BatchAction, BatchHandlers } from './ContentSelectionContext';

export function ContentSelectionProvider({ children }: { children: ReactNode }) {
  const selection = useContentSelection();
  // 一覧ページが毎レンダー登録し直す前提なので state ではなく ref に置く（再レンダーを誘発しない）
  const handlersRef = useRef<BatchHandlers>({});

  const registerBatchHandlers = (handlers: BatchHandlers) => {
    // 渡された種別だけ差し替える。作品一覧は delete だけ、ゴミ箱は restore /
    // permanentDelete だけを登録すればよい
    handlersRef.current = { ...handlersRef.current, ...handlers };
  };
  const triggerBatch = (action: BatchAction) => handlersRef.current[action]?.();

  return (
    <ContentSelectionContext.Provider value={{ ...selection, registerBatchHandlers, triggerBatch }}>
      {children}
    </ContentSelectionContext.Provider>
  );
}
